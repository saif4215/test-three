import type { OrderMode, OrderStatus } from "./status";

/**
 * What the pickup desk shows for an order, and whether it may be handed over. Pure, so the desk, its tests and the
 * order pages always agree. An order can be handed over once it is confirmed (marked ready or not); anything not yet
 * accepted, unpaid by card, cancelled or already handed over cannot.
 */
export type PickupState = "ready" | "confirmed" | "handed" | "pending" | "awaiting_payment" | "cancelled";

export interface PickupInfo {
  state: PickupState;
  label: string;
  canHandOver: boolean;
  note: string;
  tone: "ok" | "warn" | "danger" | "neutral" | "accent";
}

export function pickupInfo(status: OrderStatus): PickupInfo {
  switch (status) {
    case "ready":
      return { state: "ready", label: "Ready for pickup", canHandOver: true, note: "", tone: "ok" };
    case "confirmed":
      return { state: "confirmed", label: "Confirmed", canHandOver: true, note: "Not marked ready yet, but it is confirmed, so it can be handed over.", tone: "accent" };
    case "completed":
      return { state: "handed", label: "Already handed over", canHandOver: false, note: "This order has already been collected. Don’t hand it over again.", tone: "neutral" };
    case "pending":
      return { state: "pending", label: "Not confirmed yet", canHandOver: false, note: "This request hasn’t been accepted yet. Confirm it first (Orders, then Confirm).", tone: "warn" };
    case "awaiting_payment":
      return { state: "awaiting_payment", label: "Waiting for card payment", canHandOver: false, note: "The card payment hasn’t gone through, so there is nothing to hand over yet.", tone: "warn" };
    case "cancelled":
      return { state: "cancelled", label: "Cancelled", canHandOver: false, note: "This order was cancelled. Nothing to hand over.", tone: "danger" };
  }
}

/** Money still to collect at the desk: a request order (no card payment) with no payment recorded. */
export function amountDueCents(o: { mode: OrderMode; status: OrderStatus; paymentStatus: string; totalCents: number }): number {
  if (o.mode !== "request" || o.status === "cancelled" || o.status === "completed") return 0;
  return o.paymentStatus === "paid" || o.paymentStatus === "manual" ? 0 : o.totalCents;
}
