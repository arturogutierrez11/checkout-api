import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { Order } from "../../entities/orders/Order";
import { SyncFullargShipmentInteractor } from "./SyncFullargShipmentInteractor";
import { SyncOpenFullargOrdersInteractor } from "./SyncOpenFullargOrdersInteractor";

const NOW = new Date("2026-12-14T15:00:00Z");
const HOURS = 60 * 60 * 1000;

function order(
  id: string,
  hoursAgo: number,
  shippingStatus = "dispatched",
): Order {
  return {
    id,
    shippingStatus,
    fullargSentAt: new Date(NOW.getTime() - hoursAgo * HOURS),
  } as Order;
}

describe("SyncOpenFullargOrdersInteractor", () => {
  it("sincroniza cada orden abierta pidiendo avisar solo al pasar a Enviada", async () => {
    const recent = order("recent", 5);
    const old = order("old", 5 * 24);
    const orders = {
      listOpenFullargOrders: jest.fn().mockResolvedValue([recent, old]),
    };
    const sync = {
      execute: jest.fn().mockImplementation((id: string) =>
        Promise.resolve({
          id,
          shippingStatus: id === "recent" ? "shipped" : "dispatched",
        }),
      ),
    };

    const result = await new SyncOpenFullargOrdersInteractor(
      orders as unknown as IOrdersRepository,
      sync as unknown as SyncFullargShipmentInteractor,
    ).execute();

    expect(orders.listOpenFullargOrders).toHaveBeenCalledWith(30, 100);
    expect(sync.execute).toHaveBeenCalledWith("recent", {
      notifyOnlyWhenShippedNow: true,
    });
    expect(sync.execute).toHaveBeenCalledWith("old", {
      notifyOnlyWhenShippedNow: true,
    });
    expect(result).toEqual({ checked: 2, advanced: 1, failed: 0 });
  });

  it("si una orden falla, sigue con las demás", async () => {
    const orders = {
      listOpenFullargOrders: jest
        .fn()
        .mockResolvedValue([order("a", 1), order("b", 1)]),
    };
    const sync = {
      execute: jest
        .fn()
        .mockRejectedValueOnce(new Error("Fullarg caído"))
        .mockResolvedValueOnce({ id: "b", shippingStatus: "shipped" }),
    };

    const result = await new SyncOpenFullargOrdersInteractor(
      orders as unknown as IOrdersRepository,
      sync as unknown as SyncFullargShipmentInteractor,
    ).execute();

    expect(sync.execute).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ checked: 2, advanced: 1, failed: 1 });
  });
});
