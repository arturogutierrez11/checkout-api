import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { SyncFullargShipmentInteractor } from "./SyncFullargShipmentInteractor";

/** Órdenes que se siguen sincronizando: las enviadas a Fullarg en los últimos 30 días. */
const MAX_AGE_DAYS = 30;
/** Tope por corrida, para no saturar la API de Fullarg. */
const BATCH_LIMIT = 100;

export interface SyncOpenFullargOrdersResult {
  checked: number;
  /** Órdenes cuyo estado de envío cambió en esta corrida. */
  advanced: number;
  failed: number;
}

/**
 * Recorre las órdenes de Fullarg que todavía no se entregaron y las sincroniza
 * una por una (estado, operador, seguimiento). Le avisa al comprador cuando
 * detecta que la orden pasó a Enviada. Si una falla, sigue con las demás.
 */
export class SyncOpenFullargOrdersInteractor {
  constructor(
    private readonly ordersRepository: IOrdersRepository,
    private readonly syncFullargShipmentInteractor: SyncFullargShipmentInteractor,
  ) {}

  async execute(): Promise<SyncOpenFullargOrdersResult> {
    const orders = await this.ordersRepository.listOpenFullargOrders(
      MAX_AGE_DAYS,
      BATCH_LIMIT,
    );
    const result: SyncOpenFullargOrdersResult = {
      checked: orders.length,
      advanced: 0,
      failed: 0,
    };

    for (const order of orders) {
      try {
        // El mail sale cuando esta corrida detecta que Fullarg la despachó.
        const synced = await this.syncFullargShipmentInteractor.execute(
          order.id,
          { notifyOnlyWhenShippedNow: true },
        );

        if (synced.shippingStatus !== order.shippingStatus) {
          result.advanced += 1;
        }
      } catch {
        // El detalle queda en los logs del programador; seguimos con las demás.
        result.failed += 1;
      }
    }

    return result;
  }
}
