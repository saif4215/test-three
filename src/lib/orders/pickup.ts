import "server-only";
import { query } from "../db";
import type { OrderMode, OrderStatus } from "./status";
import type { Student } from "./create";

/** What the pickup desk needs to know about an order: who, what, and where it stands. */
export interface PickupOrder {
  id: string;
  orderNumber: string;
  mode: OrderMode;
  status: OrderStatus;
  paymentStatus: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  notes: string;
  students: Student[];
  fulfillmentLabel: string;
  totalCents: number;
  createdAt: Date;
  /** When it was handed over (completed), if it has been. */
  handedOverAt: Date | null;
  items: { name: string; variant: string; quantity: number }[];
}

interface Row {
  id: string;
  order_number: string;
  mode: OrderMode;
  status: OrderStatus;
  payment_status: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  notes: string;
  students: Student[];
  fulfillment_label: string;
  total_cents: number;
  created_at: Date;
  handed_over_at: Date | null;
  items: { name: string; variant: string; quantity: number }[];
}

const SELECT = `
  select o.id, o.order_number, o.mode, o.status, o.payment_status, o.customer_name, o.customer_email, o.customer_phone, o.notes,
         o.students, o.fulfillment_label, o.total_cents, o.created_at,
         (select max(e.created_at) from order_events e where e.order_id = o.id and e.to_status = 'completed') as handed_over_at,
         (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'variant', i.variant_label, 'quantity', i.quantity) order by i.product_name, i.variant_label), '[]'::jsonb)
            from order_items i where i.order_id = o.id) as items
    from orders o`;

const map = (r: Row): PickupOrder => ({
  id: r.id,
  orderNumber: r.order_number,
  mode: r.mode,
  status: r.status,
  paymentStatus: r.payment_status,
  customerName: r.customer_name,
  customerEmail: r.customer_email,
  customerPhone: r.customer_phone,
  notes: r.notes,
  students: r.students ?? [],
  fulfillmentLabel: r.fulfillment_label,
  totalCents: r.total_cents,
  createdAt: r.created_at,
  handedOverAt: r.handed_over_at,
  items: r.items ?? [],
});

/** Find orders by order number (or part of it), parent, email, phone, student name or class. Ready ones come first. */
export async function searchPickupOrders(q: string, limit = 20): Promise<PickupOrder[]> {
  const term = q.trim().slice(0, 80);
  if (!term) return [];
  const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const r = await query<Row>(
    `${SELECT}
      where o.order_number ilike $1 or o.customer_name ilike $1 or o.customer_email ilike $1 or o.customer_phone ilike $1
         or exists (select 1 from jsonb_array_elements(o.students) s where s->>'name' ilike $1 or s->>'grade' ilike $1)
      order by case o.status when 'ready' then 0 when 'confirmed' then 1 when 'pending' then 2 when 'awaiting_payment' then 3 when 'completed' then 4 else 5 end, o.created_at desc
      limit ${Math.min(Math.max(limit, 1), 50)}`,
    [like],
  );
  return r.rows.map(map);
}

/** Orders waiting to be collected: ready first, then confirmed ones not yet marked ready. */
export async function waitingPickupOrders(limit = 50): Promise<{ ready: PickupOrder[]; confirmed: PickupOrder[]; readyTotal: number; confirmedTotal: number }> {
  const cap = Math.min(Math.max(limit, 1), 100);
  const one = async (status: "ready" | "confirmed") => {
    const [rows, total] = await Promise.all([
      query<Row>(`${SELECT} where o.status = $1 order by o.updated_at, o.created_at limit ${cap}`, [status]),
      query<{ n: number }>("select count(*)::int as n from orders where status = $1", [status]),
    ]);
    return { list: rows.rows.map(map), total: total.rows[0].n };
  };
  const [ready, confirmed] = await Promise.all([one("ready"), one("confirmed")]);
  return { ready: ready.list, confirmed: confirmed.list, readyTotal: ready.total, confirmedTotal: confirmed.total };
}
