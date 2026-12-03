import "server-only";
import { query } from "../db";
import { getOrder } from "./queries";
import { compareSlips } from "./slips-pure";
import { PACKING_SCOPES, type PackingScope } from "./packing";
import { isUuid } from "../util";

export type SlipOrder = NonNullable<Awaited<ReturnType<typeof getOrder>>>;

/** One order's slip. */
export async function loadSlip(id: string): Promise<SlipOrder | null> {
  return isUuid(id) ? getOrder(id) : null;
}

/** Slips for a group of orders (same groups as the packing list), in class order. At most 200 at a time. */
export async function loadSlips(scope: PackingScope, method?: string): Promise<{ slips: SlipOrder[]; methods: string[]; total: number }> {
  const statuses = PACKING_SCOPES[scope].statuses as readonly string[];
  const params: unknown[] = [statuses];
  let methodSql = "";
  if (method) {
    params.push(method);
    methodSql = "and o.fulfillment_label = $2";
  }
  const total = Number((await query<{ n: string }>(`select count(*) as n from orders o where o.status = any($1::text[]) ${methodSql}`, params)).rows[0].n);
  const ids = (await query<{ id: string }>(`select o.id from orders o where o.status = any($1::text[]) ${methodSql} order by o.created_at limit 200`, params)).rows.map((r) => r.id);
  const found = (await Promise.all(ids.map((id) => getOrder(id)))).filter((x): x is SlipOrder => !!x);
  found.sort((a, b) =>
    compareSlips(
      { customerName: a.order.customer_name, orderNumber: a.order.order_number, students: a.order.students },
      { customerName: b.order.customer_name, orderNumber: b.order.order_number, students: b.order.students },
    ),
  );
  const methods = (await query<{ l: string }>("select distinct fulfillment_label as l from orders where fulfillment_label <> '' order by 1")).rows.map((r) => r.l);
  return { slips: found, methods, total };
}
