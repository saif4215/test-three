import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { PACKING_SCOPES, type PackingScope } from "@/lib/orders/packing";
import { loadSlips } from "@/lib/orders/slips";
import { getStoreSettings } from "@/lib/settings";
import { getPublishedContent } from "@/lib/content";
import { AdminHeading, Breadcrumb } from "@/components/admin-ui";
import { PrintButton } from "@/components/admin-forms";
import { EmptyState } from "@/components/ui";
import { OrderSlip } from "@/components/order-slip";

export const metadata = { title: "Order slips" };

export default async function OrderSlipsPage({ searchParams }: { searchParams: Promise<{ scope?: string; method?: string }> }) {
  await requireAdmin("orders.view");
  const sp = await searchParams;
  const scope: PackingScope = sp.scope && sp.scope in PACKING_SCOPES ? (sp.scope as PackingScope) : "active";
  const [data, settings, content] = await Promise.all([loadSlips(scope, sp.method || undefined), getStoreSettings(), getPublishedContent()]);
  return (
    <>
      <div className="no-print">
        <Breadcrumb items={[{ href: "/admin/orders", label: "Orders" }, { label: "Order slips" }]} />
        <AdminHeading title="Order slips" actions={<><Link href="/admin/orders/packing-list" className="btn-secondary">Packing list</Link>{data.slips.length > 0 ? <PrintButton label={`Print ${data.slips.length} ${data.slips.length === 1 ? "slip" : "slips"}`} /> : null}</>}>
          One slip per order, in class order, so each class’s slips come out together. Print them all, or save as a PDF from the print window.
        </AdminHeading>
        <form method="get" className="card mb-6 flex flex-wrap items-end gap-4 p-5">
          <div><label htmlFor="scope" className="label">Which orders</label><select id="scope" name="scope" defaultValue={scope} className="field">{(Object.keys(PACKING_SCOPES) as PackingScope[]).map((k) => <option key={k} value={k}>{PACKING_SCOPES[k].label}</option>)}</select></div>
          {data.methods.length > 0 ? <div><label htmlFor="method" className="label">Pickup / delivery</label><select id="method" name="method" defaultValue={sp.method ?? ""} className="field"><option value="">All</option>{data.methods.map((m) => <option key={m} value={m}>{m}</option>)}</select></div> : null}
          <button type="submit" className="btn-primary">Show</button>
        </form>
        {data.total > data.slips.length ? <p className="mb-4 text-sm text-muted">Showing the first {data.slips.length} of {data.total}. Narrow it with the pickup / delivery choice to print the rest.</p> : null}
      </div>
      {data.slips.length === 0 ? (
        <div className="no-print"><EmptyState title="No slips to print">There are no orders in this group right now.</EmptyState></div>
      ) : (
        data.slips.map((s) => <OrderSlip key={s.order.id} data={s} storeName={settings.storeName} contact={content.contact} timezone={settings.timezone} />)
      )}
    </>
  );
}
