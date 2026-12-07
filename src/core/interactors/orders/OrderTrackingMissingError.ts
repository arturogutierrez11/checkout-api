export class OrderTrackingMissingError extends Error {
  constructor(public readonly orderId: string) {
    super(
      "La orden todavía no tiene datos de despacho: sincronizala con Fullarg cuando la despachen.",
    );
    this.name = "OrderTrackingMissingError";
  }
}
