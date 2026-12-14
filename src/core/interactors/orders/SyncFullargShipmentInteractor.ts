import { IOrderEventsRepository } from "../../adapters/repositories/orderEvents/IOrderEventsRepository";
import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { IFullargGateway } from "../../adapters/services/fullarg/IFullargGateway";
import { IOrderEmailSender } from "../../adapters/services/orderEmail/IOrderEmailSender";
import { Order } from "../../entities/orders/Order";
import { FullargOrderDetail } from "../../entities/fullarg/FullargOrder";
import { OrderNotFoundError } from "./OrderNotFoundError";
import { OrderNotInFullargError } from "./OrderNotInFullargError";

export interface SyncFullargShipmentOptions {
  /**
   * Si Fullarg no responde, seguir con lo que ya tenemos guardado (por ejemplo
   * un tracking que llegó en el webhook) en vez de fallar. Lo usa el webhook.
   */
  tolerateFetchError?: boolean;
  /**
   * Solo avisarle al comprador si es esta sincronización la que pasa la orden a
   * "Enviada". La usa la sincronización automática: así una orden que ya
   * figuraba enviada (por ejemplo, de antes de existir este proceso) no recibe
   * un "tu pedido está en camino" tarde.
   */
  notifyOnlyWhenShippedNow?: boolean;
}

/**
 * Le pregunta a Fullarg cómo va una orden (order_detail), guarda el operador y
 * el seguimiento, y cuando ya salió del depósito le avisa al comprador por
 * mail, una sola vez. Es la fuente de verdad del despacho: no depende de cómo
 * venga armado el payload del webhook.
 *
 * Hay dos casos para el mail:
 * - Correo (Andreani, etc.): sale cuando hay número de seguimiento.
 * - Flex (envío en el día): no tiene número, sale apenas la despachan.
 */
export class SyncFullargShipmentInteractor {
  constructor(
    private readonly ordersRepository: IOrdersRepository,
    private readonly orderEventsRepository: IOrderEventsRepository,
    private readonly fullargGateway: IFullargGateway,
    private readonly orderEmailSender: IOrderEmailSender,
  ) {}

  async execute(
    orderId: string,
    options: SyncFullargShipmentOptions = {},
  ): Promise<Order> {
    const order = await this.ordersRepository.getById(orderId);

    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    if (!order.fullargSalesOrder) {
      throw new OrderNotInFullargError(orderId);
    }

    let detail: FullargOrderDetail | null = null;

    try {
      detail = await this.fullargGateway.getOrderDetail(
        order.fullargSalesOrder,
      );
    } catch (err) {
      if (!options.tolerateFetchError) {
        throw err;
      }

      await this.orderEventsRepository.append({
        orderId,
        eventType: "fullarg_sync_failed",
        payload: { message: err instanceof Error ? err.message : String(err) },
      });
    }

    let movedToShipped = false;

    if (detail) {
      await this.ordersRepository.updateFullargStatus(
        orderId,
        detail.fulfillmentStatus ?? order.fullargStatus ?? "unknown",
        {
          carrier: detail.carrier,
          trackingNumber: detail.trackingNumber,
          trackingUrl: detail.trackingUrl,
        },
      );

      const open =
        order.shippingStatus === "pending_dispatch" ||
        order.shippingStatus === "dispatched";

      if (
        detail.delivered &&
        order.shippingStatus !== "delivered" &&
        order.shippingStatus !== "cancelled"
      ) {
        await this.ordersRepository.setShippingStatus(orderId, "delivered");
      } else if (detail.shipped && open) {
        await this.ordersRepository.setShippingStatus(orderId, "shipped");
        movedToShipped = true;
      } else if (
        !detail.shipped &&
        order.shippingStatus === "pending_dispatch"
      ) {
        // Está en Fullarg pero todavía no salió: ya no está "por despachar".
        await this.ordersRepository.setShippingStatus(orderId, "dispatched");
      }
    }

    const updated = (await this.ordersRepository.getById(orderId)) ?? order;

    // Sin detalle de Fullarg solo sirve un seguimiento ya guardado.
    const shipped = detail
      ? detail.shipped
      : Boolean(updated.shippingTrackingNumber);
    const readyToNotify =
      shipped &&
      (Boolean(updated.shippingTrackingNumber) || detail?.sameDay === true);

    // Si ya la entregaron, el "está en camino" llega tarde: no se manda.
    if (
      readyToNotify &&
      (!options.notifyOnlyWhenShippedNow || movedToShipped) &&
      detail?.delivered !== true &&
      updated.status === "approved"
    ) {
      await this.notifyBuyer(updated);
    }

    return (await this.ordersRepository.getById(orderId)) ?? updated;
  }

  /** "Primero en llegar gana": si ya se mandó (o lo está mandando otro), no repite. */
  private async notifyBuyer(order: Order): Promise<void> {
    const claimed = await this.ordersRepository.claimShippedEmail(order.id);

    if (!claimed) {
      return;
    }

    try {
      await this.orderEmailSender.sendOrderShipped(order);
      await this.orderEventsRepository.append({
        orderId: order.id,
        eventType: "shipped_email_sent",
        payload: {
          provider: "fullarg",
          carrier: order.shippingCarrier,
          trackingNumber: order.shippingTrackingNumber,
        },
      });
    } catch (err) {
      await this.ordersRepository.releaseShippedEmail(order.id);
      await this.orderEventsRepository.append({
        orderId: order.id,
        eventType: "shipped_email_failed",
        payload: { message: err instanceof Error ? err.message : String(err) },
      });
    }
  }
}
