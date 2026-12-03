import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { loadSlip } from "@/lib/orders/slips";
import { getStoreSettings } from "@/lib/settings";
import { getPublishedContent } from "@/lib/content";
import { AdminHeading, Breadcrumb } from "@/components/admin-ui";
import { PrintButton } from "@/components/admin-forms";
import { OrderSlip } from "@/components/order-slip";

export const metadata = { title: "Order slip" };

export default async function OrderSlipPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("orders.view");
  const { id } = await params;
  const [data, settings, content] = await Promise.all([loadSlip(id), getStoreSettings(), getPublishedContent()]);
  if (!data) notFound();
  return (
    <>
      <div className="no-print"><Breadcrumb items={[{ href: "/admin/orders", label: "Orders" }, { href: `/admin/orders/${data.order.id}`, label: data.order.order_number }, { label: "Slip" }]} /></div>
      <div className="no-print">
        <AdminHeading title="Order slip" actions={<><Link href={`/admin/orders/${data.order.id}`} className="btn-secondary">Back to the order</Link><PrintButton label="Print this slip" /></>}>
          One page for this order: what to pack, who it is for, and whether money is owed. Print it, or save it as a PDF from the print window.
        </AdminHeading>
      </div>
      <OrderSlip data={data} storeName={settings.storeName} contact={content.contact} timezone={settings.timezone} />
    </>
  );
}
