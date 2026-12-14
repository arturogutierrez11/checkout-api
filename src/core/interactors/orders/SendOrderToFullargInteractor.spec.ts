import { IOrdersRepository } from "../../adapters/repositories/orders/IOrdersRepository";
import { IProductsRepository } from "../../adapters/repositories/products/IProductsRepository";
import { IFullargGateway } from "../../adapters/services/fullarg/IFullargGateway";
import { Order } from "../../entities/orders/Order";
import { SendOrderToFullargInteractor } from "./SendOrderToFullargInteractor";

const ORDER_ID = "158973b3-b8c5-444a-9e98-e705e2af3c0f";

function build(shippingStatus: string) {
  const order = {
    id: ORDER_ID,
    status: "approved",
    shippingStatus,
    fullargSalesOrder: null,
    productId: "p1",
    productSku: "tag-one",
    quantity: 1,
    customerFirstName: "Joaco",
    customerLastName: "Vazquez Blanco",
    customerEmail: "hello@rituo.io",
    customerPhone: "1158479025",
    shippingAddress: "Amenábar 30",
    shippingFloor: null,
    shippingApartment: null,
    shippingNotes: null,
    shippingCity: "CABA",
    shippingProvince: "CABA",
    shippingPostalCode: "C1426AIB",
    billingDni: "",
  } as unknown as Order;

  const orders = {
    getById: jest.fn().mockResolvedValue(order),
    saveFullargOrder: jest.fn().mockResolvedValue(true),
    setShippingStatus: jest.fn().mockResolvedValue(true),
  };
  const products = {
    getById: jest.fn().mockResolvedValue({ bundleUnits: 1 }),
  };
  const gateway = {
    createOrder: jest.fn().mockResolvedValue({
      salesOrder: "SAL-ORD-2026-04323",
      status: "Approved",
      alreadyExisted: false,
    }),
  };
  const events = { append: jest.fn().mockResolvedValue(undefined) };

  const interactor = new SendOrderToFullargInteractor(
    orders as unknown as IOrdersRepository,
    products as unknown as IProductsRepository,
    gateway as unknown as IFullargGateway,
    events,
    "TARJET001",
  );

  return { interactor, orders };
}

describe("SendOrderToFullargInteractor — estado de envío", () => {
  it("al enviarla a Fullarg, una orden por despachar pasa sola a Despachada", async () => {
    const { interactor, orders } = build("pending_dispatch");

    await interactor.execute(ORDER_ID, "Flex", 1);

    expect(orders.setShippingStatus).toHaveBeenCalledWith(
      ORDER_ID,
      "dispatched",
    );
  });

  it("no pisa un estado más avanzado cargado a mano", async () => {
    const { interactor, orders } = build("shipped");

    await interactor.execute(ORDER_ID, "Flex", 1);

    expect(orders.setShippingStatus).not.toHaveBeenCalled();
  });
});
