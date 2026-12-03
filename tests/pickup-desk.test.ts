import { describe, expect, it } from "vitest";
import { actor, cleanDbPerTest, makeProduct, openShop, patchSettings } from "./helpers";
import { placeOrder } from "../src/lib/orders/create";
import { changeOrderStatus, recordManualPayment } from "../src/lib/orders/manage";
import { searchPickupOrders, waitingPickupOrders } from "../src/lib/orders/pickup";
import { amountDueCents, pickupInfo } from "../src/lib/orders/pickup-pure";
import { ORDER_STATUSES } from "../src/lib/orders/status";

cleanDbPerTest();

describe("what the pickup desk allows", () => {
  it("lets only confirmed or ready orders be handed over, and says why for the rest", () => {
    const can = ORDER_STATUSES.filter((s) => pickupInfo(s).canHandOver);
    expect(can).toEqual(["confirmed", "ready"]);
    expect(pickupInfo("completed").label).toBe("Already handed over");
    expect(pickupInfo("pending").note).toMatch(/Confirm it first/);
    expect(pickupInfo("awaiting_payment").note).toMatch(/card payment/);
    expect(pickupInfo("cancelled").canHandOver).toBe(false);
  });

  it("says money is due only on a request order with no payment recorded", () => {
    const base = { mode: "request" as const, status: "ready" as const, paymentStatus: "none", totalCents: 2500 };
    expect(amountDueCents(base)).toBe(2500);
    expect(amountDueCents({ ...base, paymentStatus: "manual" })).toBe(0);
    expect(amountDueCents({ ...base, paymentStatus: "paid" })).toBe(0);
    expect(amountDueCents({ ...base, mode: "online", paymentStatus: "paid" })).toBe(0);
    expect(amountDueCents({ ...base, status: "cancelled" })).toBe(0);
    expect(amountDueCents({ ...base, status: "completed" })).toBe(0);
  });
});

async function makeOrder(variantId: string, name: string, student?: { name: string; grade: string }) {
  const placed = await placeOrder({ mode: "request", items: [{ variantId, quantity: 2 }], name, email: `${name.split(" ")[0].toLowerCase()}@example.com`, students: student ? [student] : undefined });
  return placed.orderId;
}

describe("finding and listing orders at the desk", () => {
  async function setup() {
    await openShop();
    await patchSettings({ studentInfo: "optional" });
    const p = await makeProduct({ name: "Desk Polo", variants: [{ size: "M", color: "Navy", stock: 50 }] });
    const v = p.variants[0].id;
    const ready = await makeOrder(v, "Ruth Ready", { name: "Robin", grade: "4B" });
    const confirmed = await makeOrder(v, "Connie Confirmed", { name: "Casey", grade: "5A" });
    const pending = await makeOrder(v, "Penny Pending");
    const done = await makeOrder(v, "Dana Done", { name: "Drew", grade: "4B" });
    await changeOrderStatus(ready, "confirmed", actor);
    await changeOrderStatus(ready, "ready", actor);
    await changeOrderStatus(confirmed, "confirmed", actor);
    await changeOrderStatus(done, "confirmed", actor);
    await changeOrderStatus(done, "completed", actor, "Handed over at the pickup desk");
    return { ready, confirmed, pending, done };
  }

  it("lists what is waiting: ready first, then confirmed, never pending or finished", async () => {
    const o = await setup();
    const w = await waitingPickupOrders();
    expect(w.ready.map((x) => x.id)).toEqual([o.ready]);
    expect(w.confirmed.map((x) => x.id)).toEqual([o.confirmed]);
    expect([w.readyTotal, w.confirmedTotal]).toEqual([1, 1]);
    expect(w.ready[0].items).toEqual([{ name: "Desk Polo", variant: "M / Navy", quantity: 2 }]);
    expect(w.ready[0].students).toEqual([{ name: "Robin", grade: "4B" }]);
  });

  it("finds an order by parent, student, class or part of the order number, with ready ones first", async () => {
    const o = await setup();
    const byParent = await searchPickupOrders("connie");
    expect(byParent.map((x) => x.id)).toEqual([o.confirmed]);
    expect((await searchPickupOrders("robin")).map((x) => x.id)).toEqual([o.ready]);
    // Class 4B has one ready order and one already handed over: the ready one is first.
    const byClass = await searchPickupOrders("4b");
    expect(byClass.map((x) => x.id)).toEqual([o.ready, o.done]);
    const number = (await searchPickupOrders("ruth"))[0].orderNumber;
    expect((await searchPickupOrders(number.slice(-4))).some((x) => x.id === o.ready)).toBe(true);
    expect(await searchPickupOrders("   ")).toEqual([]);
    expect(await searchPickupOrders("zzzz-nobody")).toEqual([]);
  });

  it("treats % and _ in a search as plain characters, not wildcards", async () => {
    await setup();
    expect(await searchPickupOrders("%")).toEqual([]);
    expect(await searchPickupOrders("_")).toEqual([]);
  });

  it("shows when an order was handed over, so a second collection is obvious", async () => {
    const o = await setup();
    const [hit] = await searchPickupOrders("dana");
    expect(hit.id).toBe(o.done);
    expect(hit.status).toBe("completed");
    expect(hit.handedOverAt).toBeInstanceOf(Date);
    expect(pickupInfo(hit.status).canHandOver).toBe(false);
  });

  it("reports whether a change really happened, so two people can't both hand the same order over", async () => {
    const o = await setup();
    expect(await changeOrderStatus(o.ready, "completed", actor)).toBe(true);
    expect(await changeOrderStatus(o.ready, "completed", actor)).toBe(false);
  });

  it("records money taken at the desk, after which nothing is due", async () => {
    const o = await setup();
    const before = (await searchPickupOrders("ruth"))[0];
    expect(amountDueCents(before)).toBeGreaterThan(0);
    await recordManualPayment(o.ready, actor, "Collected at the pickup desk");
    const after = (await searchPickupOrders("ruth"))[0];
    expect(after.paymentStatus).toBe("manual");
    expect(amountDueCents(after)).toBe(0);
  });
});
