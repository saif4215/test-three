"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminAction, fd, UserError, type ActionState } from "@/lib/actions";
import { query } from "@/lib/db";
import { changeOrderStatus, recordManualPayment } from "@/lib/orders/manage";
import { pickupInfo } from "@/lib/orders/pickup-pure";
import type { OrderStatus } from "@/lib/orders/status";
import { isUuid } from "@/lib/util";

/**
 * Hands an order over at the pickup desk (marks it completed). Refuses anything that isn't confirmed, and refuses an order
 * that someone else just handed over, so one order can never be collected twice. Afterwards the desk is shown again with
 * a note in the address (the order may no longer be in the list that held its button).
 */
export async function handOverAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let number = "";
  const res = await adminAction("orders.manage", async (admin, ip) => {
    const id = fd(form, "id");
    if (!isUuid(id)) throw new UserError("That order wasn’t found.");
    const cur = (await query<{ status: OrderStatus; order_number: string }>("select status, order_number from orders where id = $1", [id])).rows[0];
    if (!cur) throw new UserError("That order no longer exists.");
    const info = pickupInfo(cur.status);
    if (!info.canHandOver) throw new UserError(`${cur.order_number}: ${info.note}`);
    number = cur.order_number;
    const changed = await changeOrderStatus(id, "completed", { id: admin.id, label: admin.email }, "Handed over at the pickup desk", ip);
    if (!changed) throw new UserError(`${cur.order_number} was just handed over by someone else. Don’t hand it over again.`);
  });
  if (!res.ok) return res;
  revalidatePath("/admin/pickup");
  revalidatePath("/admin/orders", "layout");
  const q = fd(form, "q").slice(0, 80);
  redirect(`/admin/pickup?${new URLSearchParams({ ...(q ? { q } : {}), done: number })}`);
}

/**
 * The person at the desk took the money (cash, cheque, a school account...): record it so the order shows as paid.
 * Like handing over, it shows the desk again with a note in the address: the button that was pressed is gone once the
 * order is paid, and a message inside it would go with it.
 */
export async function recordDeskPaymentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let number = "";
  const res = await adminAction("orders.payment", async (admin, ip) => {
    const id = fd(form, "id");
    if (!isUuid(id)) throw new UserError("That order wasn’t found.");
    number = (await query<{ order_number: string }>("select order_number from orders where id = $1", [id])).rows[0]?.order_number ?? "";
    await recordManualPayment(id, { id: admin.id, label: admin.email }, "Collected at the pickup desk", ip);
  });
  if (!res.ok) return res;
  revalidatePath("/admin/pickup");
  const q = fd(form, "q").slice(0, 80);
  redirect(`/admin/pickup?${new URLSearchParams({ ...(q ? { q } : {}), paid: number })}`);
}
