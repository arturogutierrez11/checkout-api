import {
  CreateManualOrderData,
  CreateOrderData,
  MarkShippedData,
  Order,
  OrderStatus,
  SaveFullargOrderData,
  SaveShipmentData,
  ShippingStatus,
  UpdateMpPaymentInfoData,
} from "../../../entities/orders/Order";

export const ORDERS_REPOSITORY = Symbol("ORDERS_REPOSITORY");

export interface IOrdersRepository {
  create(data: CreateOrderData): Promise<Order>;
  /** Inserted already 'approved' (payment happened outside the system). */
  createManual(data: CreateManualOrderData): Promise<Order>;
  getById(id: string): Promise<Order | null>;
  findByZipnovaShipmentId(shipmentId: string): Promise<Order | null>;
  findByFullargSalesOrder(salesOrder: string): Promise<Order | null>;
  /**
   * Approved orders sent to Fullarg in the last `maxAgeDays` that aren't delivered or cancelled yet,
   * oldest first: the ones the periodic sync still has to follow.
   */
  listOpenFullargOrders(maxAgeDays: number, limit: number): Promise<Order[]>;
  list(filter: {
    status?: OrderStatus;
    limit: number;
    offset: number;
  }): Promise<Order[]>;
  setMpPreference(
    orderId: string,
    preferenceId: string,
    initPoint: string,
  ): Promise<void>;
  markPaymentInitFailed(orderId: string): Promise<void>;
  /** Atomic: only flips status if it was still 'pending'. Returns whether it did. */
  transitionStatusFromPending(
    orderId: string,
    toStatus: Extract<OrderStatus, "approved" | "rejected" | "cancelled">,
    mp: UpdateMpPaymentInfoData,
  ): Promise<boolean>;
  /**
   * Atomic: approves an order on an approved Mercado Pago payment. Besides
   * 'pending', it also recovers an order an earlier attempt left 'rejected'
   * (or 'cancelled' by Mercado Pago itself, never by an admin), since the
   * buyer can retry with another card from the same checkout. Returns the
   * status it came from, or null if it didn't change anything.
   */
  approveFromMercadoPago(
    orderId: string,
    mp: UpdateMpPaymentInfoData,
  ): Promise<OrderStatus | null>;
  updateMpPaymentInfo(
    orderId: string,
    mp: UpdateMpPaymentInfoData,
  ): Promise<void>;
  /** Atomic: only approves a bank-transfer order that is still 'pending' (admin confirmed the money arrived). Returns whether it did. */
  approveBankTransfer(orderId: string): Promise<boolean>;
  /** Atomic: only sets email_sent_at if it was still null. Returns whether it did. */
  markEmailSent(orderId: string): Promise<boolean>;
  clearEmailSent(orderId: string): Promise<void>;
  /** Atomic: only sets meta_purchase_sent_at if it was still null. Returns whether it did. */
  markMetaPurchaseSent(orderId: string): Promise<boolean>;
  clearMetaPurchaseSent(orderId: string): Promise<void>;
  /** Atomic: only cancels if it was still 'pending'. Returns whether it did. */
  cancelPending(orderId: string): Promise<boolean>;
  /** Atomic: only marks shipped if the order is 'approved' and not shipped yet. Returns whether it did. */
  markShipped(orderId: string, data: MarkShippedData): Promise<boolean>;
  /** Atomic: only saves if the order doesn't already have a Zipnova shipment (idempotency). Returns whether it did. */
  saveShipmentDetails(
    orderId: string,
    data: SaveShipmentData,
  ): Promise<boolean>;
  /** Atomic: only saves if the order wasn't sent to Fullarg yet (idempotency). Returns whether it did. */
  saveFullargOrder(
    orderId: string,
    data: SaveFullargOrderData,
  ): Promise<boolean>;
  /** Records the last event Fullarg reported via webhook; optionally fills carrier/tracking when it provides them. */
  updateFullargStatus(
    orderId: string,
    status: string,
    shipment?: {
      carrier: string | null;
      trackingNumber: string | null;
      /** Link de seguimiento que informe Fullarg; se guarda en shipping_label_url, que es el que usa el mail. */
      trackingUrl?: string | null;
    },
  ): Promise<void>;
  /**
   * Atomic "first one wins": reserves the right to send the shipped email. Only succeeds if the
   * email wasn't sent yet. Whether the order is ready to notify is the caller's call (Flex has no tracking number).
   * Returns whether this call got it.
   */
  claimShippedEmail(orderId: string): Promise<boolean>;
  /** Gives the claim back (the send failed) so a later webhook or a manual retry can try again. */
  releaseShippedEmail(orderId: string): Promise<void>;
  /** Stamps the shipped email as sent regardless of its previous state (manual resend). */
  markShippedEmailSent(orderId: string): Promise<void>;
  /** Clears a voided Zipnova shipment so a new label can be generated. Atomic: only clears if one was actually set. Returns whether it did. */
  resetShippingLabel(orderId: string): Promise<boolean>;
  /** Pass null to unassign. Returns whether the order existed. */
  assignDispatcher(
    orderId: string,
    dispatcher: string | null,
  ): Promise<boolean>;
  /** Manual (or webhook-driven) status set. Stamps shipped_at when transitioning to 'shipped' if not already set. Returns whether the order existed. */
  setShippingStatus(orderId: string, status: ShippingStatus): Promise<boolean>;
  /** Records the last raw status Zipnova reported, independent of the simplified shippingStatus. */
  updateZipnovaRawStatus(orderId: string, rawStatus: string): Promise<void>;
  /** Manual invoicing flag until a real AFIP/ARCA integration exists. Returns whether the order existed. */
  setInvoiceStatus(orderId: string, invoiced: boolean): Promise<boolean>;
}
