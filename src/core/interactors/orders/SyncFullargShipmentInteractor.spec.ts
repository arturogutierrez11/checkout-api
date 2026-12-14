import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { IFullargGateway } from "../../adapters/services/fullarg/IFullargGateway";
import { IOrderEmailSender } from "../../adapters/services/orderEmail/IOrderEmailSender";
import { FullargOrderDetail } from "../../entities/fullarg/FullargOrder";
import { Order } from "../../entities/orders/Order";
import { OrderNotInFullargError } from "./OrderNotInFullargError";
import { SyncFullargShipmentInteractor } from "./SyncFullargShipmentInteractor";

const ORDER_ID = "2d61b1c1-ff47-46cc-885a-32ba36ed8bc6";

const flexShipped: FullargOrderDetail = {
  fulfillmentStatus: "Shipped",
  shipped: true,
  delivered: false,
  carrier: "Flex",
  sameDay: true,
  trackingNumber: null,
  trackingUrl: null,
};

function build(
  detail: FullargOrderDetail | Error,
  overrides: Partial<Order> = {},
  claim = true,
) {
  const order = {
    id: ORDER_ID,
    status: "approved",
    shippingStatus: "dispatched",
    fullargSalesOrder: "SAL-ORD-2026-02281",
    fullargStatus: "Approved",
    shippingCarrier: null,
    shippingTrackingNumber: null,
    ...overrides,
  } as Order;

  const orders = {
    getById: jest.fn().mockResolvedValue(order),
    updateFullargStatus: jest.fn().mockResolvedValue(undefined),
    setShippingStatus: jest.fn().mockResolvedValue(true),
    claimShippedEmail: jest.fn().mockResolvedValue(claim),
    releaseShippedEmail: jest.fn().mockResolvedValue(undefined),
  };
  const events = { append: jest.fn().mockResolvedValue(undefined) };
  const gateway = {
    getOrderDetail:
      detail instanceof Error
        ? jest.fn().mockRejectedValue(detail)
        : jest.fn().mockResolvedValue(detail),
  };
  const sender = { sendOrderShipped: jest.fn().mockResolvedValue(undefined) };

  const interactor = new SyncFullargShipmentInteractor(
    orders as unknown as IOrdersRepository,
    events,
    gateway as unknown as IFullargGateway,
    sender as unknown as IOrderEmailSender,
  );

  return { interactor, orders, events, gateway, sender };
}

describe("SyncFullargShipmentInteractor", () => {
  it("Flex despachado: guarda el operador, marca enviada y avisa aunque no haya número", async () => {
    const { interactor, orders, sender, events } = build(flexShipped);

    await interactor.execute(ORDER_ID);

    expect(orders.updateFullargStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "Shipped",
      { carrier: "Flex", trackingNumber: null, trackingUrl: null },
    );
    expect(orders.setShippingStatus).toHaveBeenCalledWith(ORDER_ID, "shipped");
    expect(sender.sendOrderShipped).toHaveBeenCalledTimes(1);
    expect(events.append).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "shipped_email_sent" }),
    );
  });

  it("correo con seguimiento: avisa cuando hay número", async () => {
    const { interactor, sender } = build(
      {
        fulfillmentStatus: "Shipped",
        shipped: true,
        delivered: false,
        carrier: "Andreani",
        sameDay: false,
        trackingNumber: "360002345678901",
        trackingUrl:
          "https://www.andreani.com/#!/informacionEnvio/360002345678901",
      },
      { shippingTrackingNumber: "360002345678901" },
    );

    await interactor.execute(ORDER_ID);

    expect(sender.sendOrderShipped).toHaveBeenCalledTimes(1);
  });

  it("correo despachado pero todavía sin número: espera, no avisa", async () => {
    const { interactor, sender, orders } = build({
      fulfillmentStatus: "Shipped",
      shipped: true,
      delivered: false,
      carrier: "Andreani",
      sameDay: false,
      trackingNumber: null,
      trackingUrl: null,
    });

    await interactor.execute(ORDER_ID);

    expect(orders.claimShippedEmail).not.toHaveBeenCalled();
    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("si Fullarg todavía no despachó, no avisa ni cambia el estado", async () => {
    const { interactor, sender, orders } = build({
      fulfillmentStatus: "Packing",
      shipped: false,
      delivered: false,
      carrier: "Flex",
      sameDay: true,
      trackingNumber: null,
      trackingUrl: null,
    });

    await interactor.execute(ORDER_ID);

    expect(orders.setShippingStatus).not.toHaveBeenCalled();
    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("si Fullarg la informa entregada, queda Entregada y no se manda el mail de envío", async () => {
    const { interactor, orders, sender } = build({
      ...flexShipped,
      fulfillmentStatus: "Delivered",
      delivered: true,
    });

    await interactor.execute(ORDER_ID);

    expect(orders.setShippingStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "delivered",
    );
    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("en la sincronización automática avisa cuando la pasa a Enviada", async () => {
    const { interactor, orders, sender } = build(flexShipped);

    await interactor.execute(ORDER_ID, { notifyOnlyWhenShippedNow: true });

    expect(orders.setShippingStatus).toHaveBeenCalledWith(ORDER_ID, "shipped");
    expect(sender.sendOrderShipped).toHaveBeenCalledTimes(1);
  });

  it("en la sincronización automática no avisa si ya figuraba Enviada", async () => {
    const { interactor, orders, sender } = build(flexShipped, {
      shippingStatus: "shipped",
    });

    await interactor.execute(ORDER_ID, { notifyOnlyWhenShippedNow: true });

    expect(orders.claimShippedEmail).not.toHaveBeenCalled();
    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("una orden en Fullarg que todavía no salió pasa de Por despachar a Despachada", async () => {
    const { interactor, orders, sender } = build(
      { ...flexShipped, fulfillmentStatus: "Sent to WMS", shipped: false },
      { shippingStatus: "pending_dispatch" },
    );

    await interactor.execute(ORDER_ID);

    expect(orders.setShippingStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "dispatched",
    );
    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("no repite el mail si ya se mandó", async () => {
    const { interactor, sender } = build(flexShipped, {}, false);

    await interactor.execute(ORDER_ID);

    expect(sender.sendOrderShipped).not.toHaveBeenCalled();
  });

  it("no pisa una orden ya entregada", async () => {
    const { interactor, orders } = build(flexShipped, {
      shippingStatus: "delivered",
    });

    await interactor.execute(ORDER_ID);

    expect(orders.setShippingStatus).not.toHaveBeenCalled();
  });

  it("si el mail falla, devuelve el turno y lo registra", async () => {
    const { interactor, sender, orders, events } = build(flexShipped);
    sender.sendOrderShipped.mockRejectedValue(new Error("Resend caído"));

    await interactor.execute(ORDER_ID);

    expect(orders.releaseShippedEmail).toHaveBeenCalledWith(ORDER_ID);
    expect(events.append).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "shipped_email_failed" }),
    );
  });

  it("si Fullarg no responde falla, salvo que se tolere (webhook)", async () => {
    const strict = build(new Error("timeout"));
    await expect(strict.interactor.execute(ORDER_ID)).rejects.toThrow(
      "timeout",
    );

    const tolerant = build(new Error("timeout"), {
      shippingCarrier: "Andreani",
      shippingTrackingNumber: "360002345678901",
    });
    await tolerant.interactor.execute(ORDER_ID, { tolerateFetchError: true });

    expect(tolerant.events.append).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "fullarg_sync_failed" }),
    );
    // Sin respuesta de Fullarg, usa el seguimiento que ya teníamos guardado.
    expect(tolerant.sender.sendOrderShipped).toHaveBeenCalledTimes(1);
  });

  it("falla si la orden todavía no está en Fullarg", async () => {
    const { interactor } = build(flexShipped, { fullargSalesOrder: null });

    await expect(interactor.execute(ORDER_ID)).rejects.toBeInstanceOf(
      OrderNotInFullargError,
    );
  });
});
