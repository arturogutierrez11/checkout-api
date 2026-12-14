import { FullargGateway } from "./FullargGateway";
import { env } from "../../../config/env";

const input = {
  externalOrderId: "1408365d-4ef8-4283-8597-ca33e4b2dc7d",
  idempotencyKey: "rituo-1408365d-4ef8-4283-8597-ca33e4b2dc7d",
  sku: "TARJET001",
  quantity: 2,
  buyer: { name: "Ana Pérez", email: "ana@example.com", phone: "+5491100000000" },
  shipping: {
    address: "Av. Corrientes 1234",
    city: "CABA",
    state: "CABA",
    postalCode: "1043",
  },
};

function mockFetch(status: number, body: unknown): jest.Mock {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe("FullargGateway.createOrder", () => {
  beforeAll(() => {
    env.fullargApiKey = "fullarg_sk_test";
  });

  it("lee la respuesta envuelta en `message` (formato real de Fullarg)", async () => {
    const fetchMock = mockFetch(200, {
      message: {
        ok: 1,
        created: true,
        already_exists: false,
        sales_order: "SAL-ORD-2026-01891",
        status: "Approved",
        external_order_id: input.externalOrderId,
        idempotent_replay: false,
      },
    });

    const result = await new FullargGateway().createOrder(input);

    expect(result).toEqual({
      salesOrder: "SAL-ORD-2026-01891",
      status: "Approved",
      alreadyExisted: false,
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      input.idempotencyKey,
    );
    expect(JSON.parse(init.body as string).items).toEqual([
      { sku: "TARJET001", qty: 2 },
    ]);
  });

  it("manda shipping_method solo cuando se eligió un operador", async () => {
    const ok = {
      message: { ok: 1, sales_order: "SAL-ORD-2026-01891", status: "Approved" },
    };

    const withMethod = mockFetch(200, ok);
    await new FullargGateway().createOrder({ ...input, shippingMethod: "flex" });
    const [, a] = withMethod.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(a.body as string).shipping_method).toBe("flex");

    const withoutMethod = mockFetch(200, ok);
    await new FullargGateway().createOrder(input);
    const [, b] = withoutMethod.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(b.body as string)).not.toHaveProperty("shipping_method");
  });

  it("manda las notas de entrega como `note`, recortadas a 500 caracteres", async () => {
    const ok = {
      message: { ok: 1, sales_order: "SAL-ORD-2026-01891", status: "Approved" },
    };

    const withNote = mockFetch(200, ok);
    await new FullargGateway().createOrder({
      ...input,
      note: "x".repeat(600),
    });
    const [, a] = withNote.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(a.body as string).note).toHaveLength(500);

    const withoutNote = mockFetch(200, ok);
    await new FullargGateway().createOrder(input);
    const [, b] = withoutNote.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(b.body as string)).not.toHaveProperty("note");
  });

  it("manda el DNI del comprador en buyer y en shipping cuando lo hay", async () => {
    const ok = {
      message: { ok: 1, sales_order: "SAL-ORD-2026-01891", status: "Approved" },
    };

    const withDni = mockFetch(200, ok);
    await new FullargGateway().createOrder({
      ...input,
      buyer: { ...input.buyer, dni: "30123456" },
    });
    const [, a] = withDni.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(a.body as string) as {
      buyer: { dni?: string };
      shipping: { dni?: string };
    };
    expect(sent.buyer.dni).toBe("30123456");
    expect(sent.shipping.dni).toBe("30123456");

    const withoutDni = mockFetch(200, ok);
    await new FullargGateway().createOrder(input);
    const [, b] = withoutDni.mock.calls[0] as [string, RequestInit];
    const plain = JSON.parse(b.body as string) as {
      buyer: object;
      shipping: object;
    };
    expect(plain.buyer).not.toHaveProperty("dni");
    expect(plain.shipping).not.toHaveProperty("dni");
  });

  it("marca el reintento como ya existente", async () => {
    mockFetch(200, {
      message: {
        ok: 1,
        created: false,
        sales_order: "SAL-ORD-2026-01891",
        status: "Approved",
        idempotent_replay: true,
      },
    });

    const result = await new FullargGateway().createOrder(input);

    expect(result.alreadyExisted).toBe(true);
  });

  it("devuelve el mensaje de error de Fullarg cuando rechaza", async () => {
    mockFetch(400, {
      message: {
        error: { code: "validation_error", message: "SKU TARJET001 no existe en tu catálogo" },
      },
      exc_type: "ValidationError",
    });

    await expect(new FullargGateway().createOrder(input)).rejects.toThrow(
      /validation_error.*SKU TARJET001 no existe/,
    );
  });
});

describe("FullargGateway.getOrderDetail", () => {
  beforeAll(() => {
    env.fullargApiKey = "fullarg_sk_test";
  });

  // Forma real de order_detail de Fullarg, recortada a lo que usamos.
  const flexShippedResponse = {
    message: {
      name: "SAL-ORD-2026-02281",
      fulfillment_status: "Shipped",
      tracking: "",
      seguimiento_tracking: "",
      seguimiento_open_url: "",
      public_track_url: "",
      shipping: {
        method_detail: "Flex",
        same_day: true,
        shipping_track: { carrier: "Flex", is_flex: 1, same_day: 1 },
      },
    },
  };

  it("lee un envío Flex despachado: sin número de seguimiento", async () => {
    const fetchMock = mockFetch(200, flexShippedResponse);

    const detail = await new FullargGateway().getOrderDetail(
      "SAL-ORD-2026-02281",
    );

    expect(detail).toEqual({
      fulfillmentStatus: "Shipped",
      shipped: true,
      delivered: false,
      carrier: "Flex",
      sameDay: true,
      trackingNumber: null,
      trackingUrl: null,
    });
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("order_detail?sales_order=SAL-ORD-2026-02281");
  });

  it("lee el seguimiento y el link cuando es un correo", async () => {
    mockFetch(200, {
      message: {
        name: "SAL-ORD-2026-02290",
        fulfillment_status: "Shipped",
        tracking: "360002345678901",
        seguimiento_andreani_url:
          "https://www.andreani.com/#!/informacionEnvio/360002345678901",
        shipping: {
          method_detail: "Andreani",
          shipping_track: { carrier: "Andreani" },
        },
      },
    });

    const detail = await new FullargGateway().getOrderDetail(
      "SAL-ORD-2026-02290",
    );

    expect(detail).toMatchObject({
      shipped: true,
      sameDay: false,
      carrier: "Andreani",
      trackingNumber: "360002345678901",
      trackingUrl:
        "https://www.andreani.com/#!/informacionEnvio/360002345678901",
    });
  });

  it("completa con el dominio de Fullarg un link de seguimiento relativo", async () => {
    mockFetch(200, {
      message: {
        name: "SAL-ORD-2026-04324",
        fulfillment_status: "Shipped",
        tracking: "360003292566940",
        seguimiento_open_url:
          "/api/method/wms_3pl.api.public_track.page?t=aece0dfb39da74b57a403181e8",
      },
    });

    const detail = await new FullargGateway().getOrderDetail(
      "SAL-ORD-2026-04324",
    );

    expect(detail.trackingUrl).toBe(
      "https://app.fullarg.com/api/method/wms_3pl.api.public_track.page?t=aece0dfb39da74b57a403181e8",
    );
  });

  it("una orden entregada figura como despachada y entregada", async () => {
    mockFetch(200, {
      message: { name: "SAL-ORD-2026-02301", fulfillment_status: "Delivered" },
    });

    const detail = await new FullargGateway().getOrderDetail(
      "SAL-ORD-2026-02301",
    );

    expect(detail.shipped).toBe(true);
    expect(detail.delivered).toBe(true);
  });

  it("una orden que todavía no salió no figura como despachada", async () => {
    mockFetch(200, {
      message: { name: "SAL-ORD-2026-02300", fulfillment_status: "Packing" },
    });

    const detail = await new FullargGateway().getOrderDetail(
      "SAL-ORD-2026-02300",
    );

    expect(detail.shipped).toBe(false);
  });

  it("falla con un mensaje claro si Fullarg no encuentra la orden", async () => {
    mockFetch(404, { message: { error: { code: "not_found" } } });

    await expect(
      new FullargGateway().getOrderDetail("SAL-ORD-0000"),
    ).rejects.toThrow("Fullarg no pudo informar la orden SAL-ORD-0000 (404)");
  });
});
