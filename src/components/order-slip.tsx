import type { SlipOrder } from "@/lib/orders/slips";
import { slipPayment } from "@/lib/orders/slips-pure";
import { STATUS_LABELS } from "@/lib/orders/status";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/util";

interface Contact {
  email: string;
  phone: string;
  address: string;
  hours: string;
}

const Box = () => <span aria-hidden="true" className="mr-2 inline-block size-5 translate-y-1 border-2 border-ink" />;

/**
 * One printable order slip. Black and white on purpose (printers and "background graphics" vary), so the one thing that
 * must not be missed, money to collect, is shown with a thick border and capital letters, not a colour.
 */
export function OrderSlip({ data, storeName, contact, timezone }: { data: SlipOrder; storeName: string; contact: Contact; timezone: string }) {
  const o = data.order;
  const pay = slipPayment({ mode: o.mode, status: o.status, paymentStatus: o.payment_status, totalCents: o.total_cents }, formatMoney);
  const units = data.items.reduce((n, i) => n + i.quantity, 0);
  const contactLines = [contact.email, contact.phone, contact.address].filter(Boolean);
  return (
    <section aria-label={`Order slip ${o.order_number}`} className="slip mx-auto mb-8 max-w-[44rem] break-after-page break-inside-avoid rounded-2xl border border-line bg-white p-8 text-ink last:break-after-auto print:mb-0 print:max-w-none print:rounded-none print:border-0 print:p-0">
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-3">
        <p className="text-2xl font-extrabold tracking-[-0.04em]">{storeName}</p>
        <p className="text-sm font-semibold uppercase tracking-wider">Order slip</p>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <p className="text-4xl font-semibold tracking-tight">{o.order_number}</p>
        <p className="text-sm">Placed {formatDateTime(o.created_at, timezone)} · {STATUS_LABELS[o.status]}</p>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2 print:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider">Parent / customer</h3>
          <p className="mt-1 text-lg font-medium">{o.customer_name}</p>
          <p className="text-sm">{o.customer_email}</p>
          {o.customer_phone ? <p className="text-sm">{o.customer_phone}</p> : null}
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider">{o.students.length > 1 ? "Students" : "Student"}</h3>
          {o.students.length ? (
            <ul className="mt-1 text-lg font-medium">
              {o.students.map((s, i) => <li key={i}>{s.name}{s.grade ? <span className="font-normal"> ({s.grade})</span> : null}</li>)}
            </ul>
          ) : (
            <p className="mt-1 text-sm">None given</p>
          )}
          {o.fulfillment_label ? <p className="mt-1 text-sm">{o.fulfillment_label}</p> : null}
        </div>
      </div>

      <h3 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wider">Items ({units})</h3>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-ink text-sm"><th scope="col" className="w-16 py-1.5 pr-3 font-semibold">Qty</th><th scope="col" className="py-1.5 pr-3 font-semibold">Item</th><th scope="col" className="py-1.5 font-semibold">Size / colour</th></tr>
        </thead>
        <tbody>
          {data.items.map((i) => (
            <tr key={i.id} className="border-b border-line align-top text-lg">
              <td className="py-2 pr-3 font-semibold">{i.quantity}</td>
              <td className="py-2 pr-3">{i.product_name}</td>
              <td className="py-2">{i.variant_label || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {o.notes ? <p className="mt-4 border-2 border-dashed border-ink px-4 py-2.5"><span className="font-semibold">Customer note:</span> {o.notes}</p> : null}

      <p className={`mt-5 px-4 py-3 text-center text-2xl font-extrabold uppercase tracking-wide ${pay.kind === "collect" ? "border-4 border-ink" : "border border-ink"}`}>{pay.text}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-lg">
        <span><Box />Packed</span>
        <span><Box />Handed over</span>
        <span className="flex-1 whitespace-nowrap">Initials <span className="inline-block w-28 border-b-2 border-ink align-bottom">&nbsp;</span></span>
      </div>

      <div className="mt-6 border-t border-line pt-3 text-xs">
        <p>Please keep this slip until the order is collected.</p>
        {contactLines.length ? <p className="mt-0.5">{contactLines.join(" · ")}</p> : null}
        {contact.hours ? <p className="mt-0.5 whitespace-pre-line">{contact.hours}</p> : null}
      </div>
    </section>
  );
}
