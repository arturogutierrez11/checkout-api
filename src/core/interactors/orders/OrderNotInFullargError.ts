export class OrderNotInFullargError extends Error {
  constructor(public readonly orderId: string) {
    super("La orden todavía no se envió a Fullarg.");
    this.name = "OrderNotInFullargError";
  }
}
