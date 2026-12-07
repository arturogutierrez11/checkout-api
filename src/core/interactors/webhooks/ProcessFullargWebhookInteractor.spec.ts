import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { Order } from "../../entities/orders/Order";
import { SyncFullargShipmentInteractor } from "../orders/SyncFullargShipmentInteractor";
import { ProcessFullargWebhookInteractor } from "./ProcessFullargWebhookInteractor";

const ORDER_ID = "1408365d-4ef8-4283-8597-ca33e4b2dc7d";

function build(overrides: Partial<Order> = {}) {
  const order = {
    id: ORDER_ID,
    status: "approved",
    shippingStatus: "pending_dispatch",
    fullargSalesOrder: "SAL-ORD-2026-01891",
    ...overrides,
  } as Order;

  const orders = {
    findByFullargSalesOrder: jest.fn().mockResolvedValue(order),
    getById: jest.fn().mockResolvedValue(order),
    updateFullargStatus: jest.fn().mockResolvedValue(undefined),
    setShippingStatus: jest.fn().mockResolvedValue(true),
  };
  const events = { append: jest.fn().mockResolvedValue(undefined) };
  const sync = { execute: jest.fn().mockResolvedValue(order) };

  const interactor = new ProcessFullargWebhookInteractor(
    orders as unknown as IOrdersRepository,
    events,
    sync as unknown as SyncFullargShipmentInteractor,
  );

  return { interactor, orders, events, sync };
}

const dispatched = {
  event: "shipment.dispatched",
  eventId: "evt-1",
  body: {
    sales_order: "SAL-ORD-2026-01891",
    carrier: "Andreani",
    tracking_number: "360002345678901",
  },
};

describe("ProcessFullargWebhookInteractor", () => {
  it("al despachar, guarda lo que venga y sincroniza con Fullarg para avisar al comprador", async () => {
    const { interactor, orders, sync } = build();

    const result = await interactor.execute(dispatched);

    expect(result).toEqual({ matched: true });
    expect(orders.updateFullargStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "shipment.dispatched",
      {
        carrier: "Andreani",
        trackingNumber: "360002345678901",
        trackingUrl: null,
      },
    );
    expect(sync.execute).toHaveBeenCalledWith(ORDER_ID, {
      tolerateFetchError: true,
    });
  });

  it("con otros eventos no sincroniza ni avisa", async () => {
    const { interactor, sync } = build();

    await interactor.execute({
      event: "order.created",
      eventId: "evt-0",
      body: { sales_order: "SAL-ORD-2026-01891" },
    });

    expect(sync.execute).not.toHaveBeenCalled();
  });

  it("no sincroniza si la orden no está aprobada", async () => {
    const { interactor, sync } = build({ status: "cancelled" });

    await interactor.execute(dispatched);

    expect(sync.execute).not.toHaveBeenCalled();
  });

  it("si la sincronización falla, no rompe el webhook y lo registra", async () => {
    const { interactor, sync, events } = build();
    sync.execute.mockRejectedValue(new Error("Fullarg caído"));

    await expect(interactor.execute(dispatched)).resolves.toEqual({
      matched: true,
    });

    expect(events.append).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "fullarg_sync_failed",
        payload: { message: "Fullarg caído" },
      }),
    );
  });

  it("avisa que no matcheó cuando el evento no trae una orden nuestra", async () => {
    const { interactor, orders, sync } = build();
    orders.findByFullargSalesOrder.mockResolvedValue(null);

    const result = await interactor.execute({
      event: "shipment.dispatched",
      eventId: "evt-3",
      body: { name: "SAL-ORD-2026-01891", tracking: "123" },
    });

    expect(result).toEqual({ matched: false });
    expect(orders.updateFullargStatus).not.toHaveBeenCalled();
    expect(sync.execute).not.toHaveBeenCalled();
  });

  it("encuentra el seguimiento anidado y aunque venga como número", async () => {
    const { interactor, orders } = build();

    await interactor.execute({
      event: "shipment.dispatched",
      eventId: "evt-2",
      body: {
        data: {
          sales_order: "SAL-ORD-2026-01891",
          shipment: {
            courier: "Correo Argentino",
            tracking_number: 360002345678901,
            tracking_url: "https://ejemplo.com/seguimiento/360002345678901",
          },
        },
      },
    });

    expect(orders.updateFullargStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "shipment.dispatched",
      {
        carrier: "Correo Argentino",
        trackingNumber: "360002345678901",
        trackingUrl: "https://ejemplo.com/seguimiento/360002345678901",
      },
    );
  });
});
