import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { IMercadoPagoGateway } from "../../adapters/services/mercadoPago/IMercadoPagoGateway";
import { Order } from "../../entities/orders/Order";
import { ApplyMercadoPagoPaymentToOrderInteractor } from "./ApplyMercadoPagoPaymentToOrderInteractor";
import { OrderNotFoundError } from "./OrderNotFoundError";

export class ResyncOrderInteractor {
  constructor(
    private readonly ordersRepository: IOrdersRepository,
    private readonly mercadoPagoGateway: IMercadoPagoGateway,
    private readonly applyMercadoPagoPaymentToOrderInteractor: ApplyMercadoPagoPaymentToOrderInteractor,
  ) {}

  async execute(orderId: string): Promise<Order> {
    const order = await this.ordersRepository.getById(orderId);

    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    const payments =
      await this.mercadoPagoGateway.searchPaymentsByExternalReference(orderId);
    // Payments come newest first. An approved one wins over any later or
    // earlier rejected attempt; otherwise the latest one decides.
    const payment =
      payments.find((candidate) => candidate.status === "approved") ??
      payments[0];

    if (!payment) {
      return order;
    }

    await this.applyMercadoPagoPaymentToOrderInteractor.execute(order, payment);

    const updated = await this.ordersRepository.getById(orderId);
    return updated ?? order;
  }
}
