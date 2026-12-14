export interface CreateFullargOrderInput {
  /** Id de nuestra orden: Fullarg lo devuelve en sus webhooks para que la reconozcamos. */
  externalOrderId: string;
  /** Misma clave siempre para la misma orden, así un reintento no duplica el envío. */
  idempotencyKey: string;
  sku: string;
  quantity: number;
  /** Operador logístico / modalidad (`shipping_method`); si falta, decide Fullarg. */
  shippingMethod?: string;
  buyer: {
    name: string;
    email: string;
    phone: string;
    /**
     * DNI del comprador. La doc de create_order no lo lista; lo mandamos en
     * buyer.dni y shipping.dni (order_detail lo expone como shipping `dni`).
     */
    dni?: string;
  };
  /** Notas de entrega (`note`, máx. 500 caracteres); se ven en "Notas del pedido" de Fullarg. */
  note?: string;
  shipping: {
    address: string;
    city: string;
    state: string;
    postalCode: string;
  };
}

export interface CreatedFullargOrder {
  salesOrder: string;
  status: string;
  /** True si Fullarg ya tenía esta orden (reintento con la misma clave). */
  alreadyExisted: boolean;
}

/** Lo que Fullarg informa hoy de una orden (order_detail), ya normalizado. */
export interface FullargOrderDetail {
  /** Estado de fulfillment en inglés, ej. "Shipped". Null si no vino. */
  fulfillmentStatus: string | null;
  /** True cuando Fullarg ya despachó la orden (o ya la entregó). */
  shipped: boolean;
  /** True cuando Fullarg informa la orden como entregada. */
  delivered: boolean;
  /** Operador logístico (ej. "Flex", "Andreani"). */
  carrier: string | null;
  /** Envío en el día con mensajero propio de Fullarg: no tiene número de seguimiento. */
  sameDay: boolean;
  trackingNumber: string | null;
  trackingUrl: string | null;
}
