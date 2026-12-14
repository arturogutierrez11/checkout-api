import { Injectable } from "@nestjs/common";
import { IFullargGateway } from "../../../core/adapters/services/fullarg/IFullargGateway";
import {
  CreateFullargOrderInput,
  CreatedFullargOrder,
  FullargOrderDetail,
} from "../../../core/entities/fullarg/FullargOrder";
import { env } from "../../../config/env";

const CREATE_ORDER_PATH = "/api/method/wms_3pl.api.public_v1.create_order";
const ORDER_DETAIL_PATH = "/api/method/wms_3pl.api.public_v1.order_detail";

/** Estados de fulfillment de Fullarg que significan "ya salió del depósito". */
const SHIPPED_STATUSES = new Set(["shipped", "delivered"]);

function text(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    const found = text(value);

    if (found) {
      return found;
    }
  }

  return null;
}

/** Fullarg a veces devuelve el link de seguimiento sin dominio ("/api/method/..."). */
function absoluteUrl(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${env.fullargBaseUrl}${url}` : url;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Contenido de create_order (docs: https://app.fullarg.com/assets/wms_3pl/help/integraciones/api-mcp.html). */
interface FullargCreateOrderResult {
  ok?: number;
  created?: boolean;
  already_exists?: boolean;
  idempotent_replay?: boolean;
  sales_order?: string;
  status?: string;
  error?: { code?: string; message?: string };
}

/**
 * La API es un backend Frappe: todo viene envuelto en `message`
 * (`{"message": {"ok": 1, "sales_order": ...}}`, y los errores como
 * `{"message": {"error": {...}}, "exc_type": ...}`).
 */
interface FullargEnvelope extends FullargCreateOrderResult {
  message?: FullargCreateOrderResult;
}

@Injectable()
export class FullargGateway implements IFullargGateway {
  async createOrder(
    input: CreateFullargOrderInput,
  ): Promise<CreatedFullargOrder> {
    if (!env.fullargApiKey) {
      throw new Error("Fullarg no está configurado (falta FULLARG_API_KEY).");
    }

    const response = await fetch(`${env.fullargBaseUrl}${CREATE_ORDER_PATH}`, {
      method: "POST",
      headers: {
        "X-API-Key": env.fullargApiKey,
        "Idempotency-Key": input.idempotencyKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        external_order_id: input.externalOrderId,
        items: [{ sku: input.sku, qty: input.quantity }],
        ...(input.shippingMethod
          ? { shipping_method: input.shippingMethod }
          : {}),
        ...(input.note ? { note: input.note.slice(0, 500) } : {}),
        buyer: {
          name: input.buyer.name,
          email: input.buyer.email,
          phone: input.buyer.phone,
          ...(input.buyer.dni ? { dni: input.buyer.dni } : {}),
        },
        shipping: {
          address: input.shipping.address,
          city: input.shipping.city,
          state: input.shipping.state,
          postal_code: input.shipping.postalCode,
          country: "AR",
          ...(input.buyer.dni ? { dni: input.buyer.dni } : {}),
        },
      }),
    });

    const text = await response.text();
    let data: FullargCreateOrderResult = {};

    try {
      const parsed = text ? (JSON.parse(text) as FullargEnvelope) : {};
      data = parsed.message ?? parsed;
    } catch {
      // Respuesta no-JSON (ej. página de error): se reporta abajo con el texto crudo.
    }

    if (!response.ok || !data.sales_order) {
      const detail =
        data.error?.message ?? (text.slice(0, 500) || "sin detalle");
      throw new Error(
        `Fullarg rechazó el envío (${response.status}${
          data.error?.code ? ` ${data.error.code}` : ""
        }): ${detail}`,
      );
    }

    return {
      salesOrder: data.sales_order,
      status: data.status ?? "Approved",
      alreadyExisted:
        data.created === false ||
        data.already_exists === true ||
        data.idempotent_replay === true,
    };
  }
  async getOrderDetail(salesOrder: string): Promise<FullargOrderDetail> {
    if (!env.fullargApiKey) {
      throw new Error("Fullarg no está configurado (falta FULLARG_API_KEY).");
    }

    const url = `${env.fullargBaseUrl}${ORDER_DETAIL_PATH}?sales_order=${encodeURIComponent(salesOrder)}`;
    const response = await fetch(url, {
      headers: { "X-API-Key": env.fullargApiKey, Accept: "application/json" },
    });
    const body = await response.text();

    let parsed: Record<string, unknown> = {};

    try {
      parsed = body ? (JSON.parse(body) as Record<string, unknown>) : {};
    } catch {
      // Respuesta no-JSON: se reporta abajo con el texto crudo.
    }

    // Frappe envuelve el resultado en `message`.
    const detail = record(parsed.message ?? parsed);

    if (!response.ok || !detail.name) {
      throw new Error(
        `Fullarg no pudo informar la orden ${salesOrder} (${response.status}): ${body.slice(0, 300) || "sin detalle"}`,
      );
    }

    const shipping = record(detail.shipping);
    const shippingTrack = record(shipping.shipping_track);
    const fulfillmentStatus = text(detail.fulfillment_status);

    return {
      fulfillmentStatus,
      shipped: SHIPPED_STATUSES.has((fulfillmentStatus ?? "").toLowerCase()),
      delivered: (fulfillmentStatus ?? "").toLowerCase() === "delivered",
      carrier: firstText(shippingTrack.carrier, shipping.method_detail),
      sameDay:
        Boolean(shipping.same_day) ||
        Boolean(shippingTrack.same_day) ||
        Boolean(shippingTrack.is_flex),
      trackingNumber: firstText(detail.tracking, detail.seguimiento_tracking),
      trackingUrl: absoluteUrl(
        firstText(
          detail.seguimiento_open_url,
          detail.public_track_url,
          detail.tracking_display_url,
          detail.seguimiento_andreani_url,
        ),
      ),
    };
  }
}
