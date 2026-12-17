import { IOrderEventsRepository } from "../../adapters/repositories/orderEvents/IOrderEventsRepository";
import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { MercadoPagoPayment } from "../../adapters/services/mercadoPago/IMercadoPagoGateway";
import { Order } from "../../entities/orders/Order";
import { ReleaseOrderStockInteractor } from "../inventory/ReleaseOrderStockInteractor";
import { NotifyOrderApprovedInteractor } from "./NotifyOrderApprovedInteractor";

function mapMpStatusToOrderStatus(
  mpStatus: string,
): "approved" | "rejected" | "cancelled" | null {
  if (mpStatus === "approved") return "approved";
  if (mpStatus === "rejected") return "rejected";
  if (mpStatus === "cancelled") return "cancelled";
  return null;
}

/**
 * Reconciles a real Mercado Pago payment against an order: records the raw
 * event, flips pending -> approved/rejected/cancelled at most once (an
 * approved payment also recovers an order a previous attempt rejected), and
 * fires the confirmation email and the Meta Purchase conversion event
 * exactly once each on approval. Shared by the webhook handler and the
 * manual "resync" admin action so both paths stay consistent and idempotent.
 */
export class ApplyMercadoPagoPaymentToOrderInteractor {
  constructor(
    private readonly ordersRepository: IOrdersRepository,
    private readonly orderEventsRepository: IOrderEventsRepository,
    private readonly releaseOrderStockInteractor: ReleaseOrderStockInteractor,
    private readonly notifyOrderApprovedInteractor: NotifyOrderApprovedInteractor,
  ) {}

  async execute(order: Order, payment: MercadoPagoPayment): Promise<void> {
    await this.orderEventsRepository.append({
      orderId: order.id,
      eventType: "webhook_received",
      payload: {
        paymentId: payment.id,
        status: payment.status,
        statusDetail: payment.statusDetail,
      },
    });

    const nextStatus = mapMpStatusToOrderStatus(payment.status);
    const mpFields = {
      mpPaymentId: String(payment.id),
      mpPaymentStatus: payment.status,
      mpPaymentStatusDetail: payment.statusDetail,
    };

    if (nextStatus === "approved") {
      // A buyer whose first card was rejected can retry from the same
      // checkout; the approved payment must win over that earlier rejection.
      const previousStatus = await this.ordersRepository.approveFromMercadoPago(
        order.id,
        mpFields,
      );

      if (previousStatus) {
        await this.orderEventsRepository.append({
          orderId: order.id,
          eventType: "status_transitioned",
          payload: {
            from: previousStatus,
            to: "approved",
            paymentId: payment.id,
          },
        });
      }

      // Only notify an order that really is approved: either this payment
      // just approved it, or it already was (a redelivered webhook, or a
      // retry after a failed email — the per-side-effect flags dedupe).
      if (previousStatus || order.status === "approved") {
        await this.notifyOrderApprovedInteractor.execute(order.id);
      }
      return;
    }

    if (nextStatus) {
      const transitioned =
        await this.ordersRepository.transitionStatusFromPending(
          order.id,
          nextStatus,
          mpFields,
        );

      if (transitioned) {
        await this.orderEventsRepository.append({
          orderId: order.id,
          eventType: "status_transitioned",
          payload: { from: "pending", to: nextStatus, paymentId: payment.id },
        });

        if (nextStatus === "rejected" || nextStatus === "cancelled") {
          await this.releaseOrderStockInteractor.execute({
            orderId: order.id,
            productId: order.productId,
            quantity: order.quantity,
            movementType: "cancellation",
            note: `mp_status_${payment.status}`,
          });
        }
      }
    } else if (order.status !== "approved") {
      // In-process/pending payments only update the payment info of an
      // order that isn't approved yet, so they never overwrite the payment
      // that actually approved it.
      await this.ordersRepository.updateMpPaymentInfo(order.id, mpFields);
    }
  }
}
