import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getStoreSettings } from "@/lib/settings";
import { searchPickupOrders, waitingPickupOrders, type PickupOrder } from "@/lib/orders/pickup";
import { amountDueCents, pickupInfo } from "@/lib/orders/pickup-pure";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/util";
import { AdminHeading, Section } from "@/components/admin-ui";
import { Alert, Badge, EmptyState } from "@/components/ui";
import { HandOverButton, RecordPaymentButton } from "@/components/hand-over-button";

export const metadata = { title: "Pickup desk" };

function OrderCard({ o, q, canPay, timezone }: { o: PickupOrder; q: string; canPay: boolean; timezone: string }) {
  const info = pickupInfo(o.status);
  const due = amountDueCents(o);
  const units = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <article className="rounded-3xl border border-line bg-white p-5 sm:p-6" aria-label={`Order ${o.orderNumber}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl font-semibold tracking-tight">{o.orderNumber}</p>
          <p className="mt-0.5 text-lg">{o.customerName}</p>
        </div>
        <Badge tone={info.tone}>{info.label}</Badge>
      </div>

      {o.students.length > 0 ? (
        <p className="mt-2 text-lg"><span className="text-muted">For:</span> {o.students.map((s) => `${s.name}${s.grade ? ` (${s.grade})` : ""}`).join(", ")}</p>
      ) : null}
      {o.fulfillmentLabel ? <p className="mt-1 text-muted">{o.fulfillmentLabel}</p> : null}

      <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wider text-muted">To hand over ({units} {units === 1 ? "item" : "items"})</h3>
      <ul className="divide-y divide-line rounded-2xl bg-soft px-4">
        {o.items.map((i, n) => (
          <li key={n} className="flex items-baseline justify-between gap-3 py-2.5 text-lg">
            <span><span className="font-semibold">{i.quantity} ×</span> {i.name}{i.variant ? <span className="text-muted"> · {i.variant}</span> : null}</span>
          </li>
        ))}
      </ul>

      {o.notes ? <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-amber-900"><span className="font-semibold">Customer note:</span> {o.notes}</p> : null}

      {due > 0 ? (
        <p className="mt-3 rounded-xl bg-amber-100 px-4 py-2.5 text-lg font-medium text-amber-900">Not paid online: collect {formatMoney(due)} at the desk.</p>
      ) : o.status !== "cancelled" && o.status !== "completed" ? (
        <p className="mt-3 text-muted">Paid ({formatMoney(o.totalCents)}).</p>
      ) : null}

      {info.state === "handed" ? (
        <p className="mt-4 rounded-xl bg-soft px-4 py-3 text-lg font-medium">Handed over{o.handedOverAt ? ` on ${formatDateTime(o.handedOverAt, timezone)}` : ""}. Don’t hand it over again.</p>
      ) : info.note && !info.canHandOver ? (
        <p className="mt-4 rounded-xl bg-soft px-4 py-3">{info.note}</p>
      ) : info.note ? (
        <p className="mt-4 text-sm text-muted">{info.note}</p>
      ) : null}

      <div className="mt-5 space-y-3">
        {info.canHandOver && due > 0 && canPay ? <RecordPaymentButton id={o.id} amount={formatMoney(due)} q={q} /> : null}
        {info.canHandOver ? <HandOverButton id={o.id} number={o.orderNumber} q={q} /> : null}
        <Link href={`/admin/orders/${o.id}`} className="inline-block text-sm underline underline-offset-4">Open the full order</Link>
      </div>
    </article>
  );
}

export default async function PickupDeskPage({ searchParams }: { searchParams: Promise<{ q?: string; done?: string; paid?: string }> }) {
  const admin = await requireAdmin("orders.manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const done = /^[A-Za-z0-9-]{4,40}$/.test(sp.done ?? "") ? sp.done : null;
  const paid = /^[A-Za-z0-9-]{4,40}$/.test(sp.paid ?? "") ? sp.paid : null;
  const settings = await getStoreSettings();
  const canPay = can(admin.role, "orders.payment");
  const [results, waiting] = await Promise.all([q ? searchPickupOrders(q) : Promise.resolve([]), q ? Promise.resolve(null) : waitingPickupOrders(50)]);

  return (
    <>
      <AdminHeading title="Pickup desk">Find an order, check what is in it, and hand it over.</AdminHeading>

      {done ? (
        <div className="mb-5">
          <Alert tone="ok" title={`Handed over: ${done}`}>Ready for the next person.</Alert>
        </div>
      ) : null}

      {paid ? (
        <div className="mb-5">
          <Alert tone="ok" title={`Payment recorded for ${paid}`}>Now you can hand it over.</Alert>
        </div>
      ) : null}

      <form method="get" action="/admin/pickup" role="search" className="mb-8 rounded-3xl border border-line bg-white p-5 sm:p-6">
        <label htmlFor="pickup-q" className="label !text-base">Order number, parent, student or class</label>
        <div className="flex flex-wrap gap-3">
          <input id="pickup-q" name="q" type="search" defaultValue={q} autoFocus autoComplete="off" inputMode="search" maxLength={80} placeholder="For example ICSI-4F7K or Robin or 4B" className="field !min-h-14 min-w-[12rem] flex-1 !text-lg" />
          <button type="submit" className="btn-primary !min-h-14 px-8 text-lg">Find</button>
          {q ? <Link href="/admin/pickup" className="btn-secondary !min-h-14">Clear</Link> : null}
        </div>
      </form>

      {q ? (
        results.length === 0 ? (
          <EmptyState title={`No orders found for “${q}”`}>Check the spelling, or try just the last few characters of the order number, or the parent’s surname.</EmptyState>
        ) : (
          <section aria-labelledby="results-h">
            <h2 id="results-h" className="mb-4 text-xl font-medium">{results.length} {results.length === 1 ? "order" : "orders"} for “{q}”</h2>
            <div className="space-y-4">{results.map((o) => <OrderCard key={o.id} o={o} q={q} canPay={canPay} timezone={settings.timezone} />)}</div>
          </section>
        )
      ) : waiting ? (
        <div className="space-y-10">
          <section aria-labelledby="ready-h">
            <h2 id="ready-h" className="mb-4 text-xl font-medium">Ready for pickup <span className="text-muted">({waiting.readyTotal})</span></h2>
            {waiting.ready.length === 0 ? (
              <p className="rounded-2xl bg-soft px-5 py-6 text-muted">Nothing is marked ready right now. Orders appear here once they are marked ready.</p>
            ) : (
              <div className="space-y-4">{waiting.ready.map((o) => <OrderCard key={o.id} o={o} q="" canPay={canPay} timezone={settings.timezone} />)}</div>
            )}
            {waiting.readyTotal > waiting.ready.length ? <p className="mt-3 text-sm text-muted">Showing the first {waiting.ready.length}. Search to find the others.</p> : null}
          </section>

          {waiting.confirmedTotal > 0 ? (
            <Section title={`Confirmed, not marked ready yet (${waiting.confirmedTotal})`}>
              <details>
                <summary className="cursor-pointer font-medium underline underline-offset-4">Show these orders</summary>
                <div className="mt-4 space-y-4">{waiting.confirmed.map((o) => <OrderCard key={o.id} o={o} q="" canPay={canPay} timezone={settings.timezone} />)}</div>
                {waiting.confirmedTotal > waiting.confirmed.length ? <p className="mt-3 text-sm text-muted">Showing the first {waiting.confirmed.length}. Search to find the others.</p> : null}
              </details>
            </Section>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
