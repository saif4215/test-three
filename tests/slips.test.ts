import { describe, expect, it } from "vitest";
import { actor, cleanDbPerTest, makeProduct, openShop, patchSettings } from "./helpers";
import { placeOrder } from "../src/lib/orders/create";
import { changeOrderStatus, recordManualPayment } from "../src/lib/orders/manage";
import { compareSlips, slipPayment } from "../src/lib/orders/slips-pure";
import { loadSlip, loadSlips } from "../src/lib/orders/slips";

cleanDbPerTest();

const money = (c: number) => "$" + (c / 100).toFixed(2);
const base = { mode: "request" as const, status: "confirmed" as const, paymentStatus: "none", totalCents: 4000 };

describe("what a slip says about money", () => {
  it("makes unpaid request orders say how much to collect", () => {
    expect(slipPayment(base, money)).toEqual({ text: "COLLECT $40.00 AT PICKUP", kind: "collect" });
    expect(slipPayment({ ...base, status: "ready" }, money).kind).toBe("collect");
  });
  it("says PAID once money is recorded or taken by card", () => {
    expect(slipPayment({ ...base, paymentStatus: "manual" }, money)).toEqual({ text: "PAID", kind: "paid" });
    expect(slipPayment({ ...base, mode: "online", paymentStatus: "paid" }, money).kind).toBe("paid");
  });
  it("says so when an order is waiting for a card payment, cancelled or already handed over", () => {
    expect(slipPayment({ ...base, mode: "online", status: "awaiting_payment", paymentStatus: "pending" }, money).kind).toBe("waiting");
    expect(slipPayment({ ...base, status: "cancelled" }, money).text).toBe("CANCELLED");
    expect(slipPayment({ ...base, status: "completed" }, money).text).toBe("HANDED OVER");
  });
});

describe("the order slips are printed in", () => {
  const o = (customerName: string, grade?: string) => ({ customerName, orderNumber: "N-" + customerName, students: grade ? [{ name: "S", grade }] : [] });
  it("class order with natural numbering, then by name, and orders with no class last", () => {
    const list = [o("Zed", "10A"), o("Amy"), o("Bob", "2B"), o("Cat", "2B"), o("Dan", "10A")];
    expect(list.sort(compareSlips).map((x) => x.customerName)).toEqual(["Bob", "Cat", "Dan", "Zed", "Amy"]);
  });
});

async function makeOrder(variantId: string, parent: string, student: { name: string; grade: string } | undefined, method?: string) {
  const placed = await placeOrder({
    mode: "request",
    items: [{ variantId, quantity: 2 }],
    name: parent,
    email: parent.split(" ")[0].toLowerCase() + "@example.com",
    students: student ? [student] : undefined,
    fulfillmentId: method,
  });
  return placed.orderId;
}

describe("loading slips", () => {
  async function setup() {
    await openShop();
    await patchSettings({
      studentInfo: "optional",
      fulfillmentMethods: [
        { id: "office", label: "School office", type: "pickup", feeCents: 0, instructions: "", enabled: true },
        { id: "class", label: "Classroom", type: "delivery", feeCents: 0, instructions: "", enabled: true },
      ],
    });
    const p = await makeProduct({ name: "Slip Polo", variants: [{ size: "M", color: "Navy", stock: 50 }] });
    const v = p.variants[0].id;
    const a = await makeOrder(v, "Zoe Zed", { name: "Zack", grade: "5A" }, "office");
    const b = await makeOrder(v, "Amy Able", { name: "Abe", grade: "3B" }, "class");
    const c = await makeOrder(v, "Pat Pending", undefined, "office");
    await changeOrderStatus(a, "confirmed", actor);
    await changeOrderStatus(b, "confirmed", actor);
    await changeOrderStatus(b, "ready", actor);
    return { a, b, c };
  }

  it("finds one order's slip, with its items, and nothing for a bad id", async () => {
    const { a } = await setup();
    const s = await loadSlip(a);
    expect(s?.order.customer_name).toBe("Zoe Zed");
    expect(s?.items.map((i) => [i.product_name, i.variant_label, i.quantity])).toEqual([["Slip Polo", "M / Navy", 2]]);
    expect(await loadSlip("not-an-id")).toBeNull();
    expect(await loadSlip("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("loads the same groups as the packing list, in class order, never pending ones", async () => {
    const { a, b, c } = await setup();
    const active = await loadSlips("active");
    expect(active.slips.map((s) => s.order.id)).toEqual([b, a]); // 3B before 5A
    expect(active.slips.some((s) => s.order.id === c)).toBe(false);
    expect((await loadSlips("ready")).slips.map((s) => s.order.id)).toEqual([b]);
    expect((await loadSlips("confirmed")).slips.map((s) => s.order.id)).toEqual([a]);
  });

  it("can be narrowed to one pickup or delivery method", async () => {
    const { a } = await setup();
    const office = await loadSlips("active", "School office");
    expect(office.slips.map((s) => s.order.id)).toEqual([a]);
    expect(office.methods).toEqual(["Classroom", "School office"]);
    expect(office.total).toBe(1);
  });

  it("shows a paid order as paid", async () => {
    const { a } = await setup();
    await recordManualPayment(a, actor, "cash");
    const s = (await loadSlip(a))!;
    expect(slipPayment({ mode: s.order.mode, status: s.order.status, paymentStatus: s.order.payment_status, totalCents: s.order.total_cents }, money).kind).toBe("paid");
  });
});
