import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { MercadoPagoPayment } from "../../adapters/services/mercadoPago/IMercadoPagoGateway";
import { Order, OrderStatus } from "../../entities/orders/Order";
import { ReleaseOrderStockInteractor } from "../inventory/ReleaseOrderStockInteractor";
import { ApplyMercadoPagoPaymentToOrderInteractor } from "./ApplyMercadoPagoPaymentToOrderInteractor";
import { NotifyOrderApprovedInteractor } from "./NotifyOrderApprovedInteractor";

const ORDER_ID = "08d58b68-3266-44e2-a39a-ed31ce53bced";

function payment(
  status: string,
  statusDetail: string,
  id = 194621617871,
): MercadoPagoPayment {
  return {
    id,
    status,
    statusDetail,
    externalReference: ORDER_ID,
    transactionAmount: 49990,
  };
}

function build(
  orderStatus: OrderStatus,
  approvedFrom: OrderStatus | null,
  transitionedFromPending = true,
) {
  const order = {
    id: ORDER_ID,
    status: orderStatus,
    productId: "product-1",
    quantity: 1,
  } as Order;

  const orders = {
    approveFromMercadoPago: jest.fn().mockResolvedValue(approvedFrom),
    transitionStatusFromPending: jest
      .fn()
      .mockResolvedValue(transitionedFromPending),
    updateMpPaymentInfo: jest.fn().mockResolvedValue(undefined),
  };
  const events = { append: jest.fn().mockResolvedValue(undefined) };
  const releaseStock = { execute: jest.fn().mockResolvedValue(undefined) };
  const notify = { execute: jest.fn().mockResolvedValue(undefined) };

  const interactor = new ApplyMercadoPagoPaymentToOrderInteractor(
    orders as unknown as IOrdersRepository,
    events,
    releaseStock as unknown as ReleaseOrderStockInteractor,
    notify as unknown as NotifyOrderApprovedInteractor,
  );

  return { interactor, order, orders, events, releaseStock, notify };
}

describe("ApplyMercadoPagoPaymentToOrderInteractor", () => {
  it("approves an order a previous card attempt left rejected", async () => {
    const { interactor, order, orders, events, notify } = build(
      "rejected",
      "rejected",
    );

    await interactor.execute(order, payment("approved", "accredited"));

    expect(orders.approveFromMercadoPago).toHaveBeenCalledWith(ORDER_ID, {
      mpPaymentId: "194621617871",
      mpPaymentStatus: "approved",
      mpPaymentStatusDetail: "accredited",
    });
    expect(orders.transitionStatusFromPending).not.toHaveBeenCalled();
    expect(events.append).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      eventType: "status_transitioned",
      payload: { from: "rejected", to: "approved", paymentId: 194621617871 },
    });
    expect(notify.execute).toHaveBeenCalledWith(ORDER_ID);
  });

  it("approves a pending order", async () => {
    const { interactor, order, notify } = build("pending", "pending");

    await interactor.execute(order, payment("approved", "accredited"));

    expect(notify.execute).toHaveBeenCalledWith(ORDER_ID);
  });

  it("does not notify when the approval could not be applied (admin-cancelled order)", async () => {
    const { interactor, order, events, notify } = build("cancelled", null);

    await interactor.execute(order, payment("approved", "accredited"));

    expect(notify.execute).not.toHaveBeenCalled();
    expect(events.append).toHaveBeenCalledTimes(1); // only webhook_received
  });

  it("still lets a redelivered approval retry notifications on an approved order", async () => {
    const { interactor, order, notify } = build("approved", null);

    await interactor.execute(order, payment("approved", "accredited"));

    expect(notify.execute).toHaveBeenCalledWith(ORDER_ID);
  });

  it("a rejected attempt after approval leaves the order and its payment alone", async () => {
    const { interactor, order, orders, releaseStock, notify } = build(
      "approved",
      null,
      false,
    );

    await interactor.execute(
      order,
      payment("rejected", "cc_rejected_card_disabled", 195759545320),
    );

    expect(orders.transitionStatusFromPending).toHaveBeenCalled();
    expect(orders.updateMpPaymentInfo).not.toHaveBeenCalled();
    expect(releaseStock.execute).not.toHaveBeenCalled();
    expect(notify.execute).not.toHaveBeenCalled();
  });

  it("rejects a pending order and releases its stock", async () => {
    const { interactor, order, releaseStock, notify } = build("pending", null);

    await interactor.execute(
      order,
      payment("rejected", "cc_rejected_card_disabled", 195759545320),
    );

    expect(releaseStock.execute).toHaveBeenCalled();
    expect(notify.execute).not.toHaveBeenCalled();
  });

  it("in-process payments don't overwrite the payment of an approved order", async () => {
    const { interactor, order, orders } = build("approved", null);

    await interactor.execute(
      order,
      payment("in_process", "pending_contingency"),
    );

    expect(orders.updateMpPaymentInfo).not.toHaveBeenCalled();
  });
});
