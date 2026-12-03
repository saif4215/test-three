import { amountDueCents } from "./pickup-pure";
import type { OrderMode, OrderStatus } from "./status";

/** What a printed order slip says about money, in words a volunteer can act on without thinking. Pure. */
export interface SlipPayment {
  text: string;
  /** "collect" means money is owed at pickup: the slip should make that impossible to miss. */
  kind: "paid" | "collect" | "waiting" | "cancelled" | "handed";
}

export function slipPayment(o: { mode: OrderMode; status: OrderStatus; paymentStatus: string; totalCents: number }, money: (cents: number) => string): SlipPayment {
  if (o.status === "cancelled") return { text: "CANCELLED", kind: "cancelled" };
  if (o.status === "completed") return { text: "HANDED OVER", kind: "handed" };
  if (o.status === "awaiting_payment") return { text: "WAITING FOR CARD PAYMENT", kind: "waiting" };
  const due = amountDueCents(o);
  if (due > 0) return { text: `COLLECT ${money(due)} AT PICKUP`, kind: "collect" };
  return { text: "PAID", kind: "paid" };
}

/** Slips are printed in class order, so each class's orders come out together; no class goes last. */
export interface SlipSortable {
  customerName: string;
  orderNumber: string;
  students: { name: string; grade: string }[];
}

const gradeOf = (o: SlipSortable): string => {
  const grades = o.students.map((s) => s.grade.trim()).filter(Boolean);
  return grades.length ? grades.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0] : "";
};

export function compareSlips(a: SlipSortable, b: SlipSortable): number {
  const ga = gradeOf(a);
  const gb = gradeOf(b);
  if (ga !== gb) {
    if (!ga) return 1;
    if (!gb) return -1;
    return ga.localeCompare(gb, undefined, { numeric: true });
  }
  return a.customerName.localeCompare(b.customerName) || a.orderNumber.localeCompare(b.orderNumber);
}
