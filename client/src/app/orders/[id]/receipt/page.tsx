import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import { getSessionUser } from '@/lib/serverSession'
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, type PaymentStatus } from '@/lib/payment'
import { fmtExpected } from '@/lib/orderUpdates'
import { fmtQty } from '@/lib/units'
import PrintButton from '@/components/PrintButton'

export const metadata: Metadata = { title: 'Order receipt — MaVeFaCo Marketplace' }

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtPlaced = (d: Date) =>
  d.toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' })

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Accepted',
  shipped: 'Shipped',
  delivered: 'Completed',
  cancelled: 'Cancelled',
}

/**
 * A printable record of one order, for its customer, its farmer and staff.
 * Prices are what was paid at the time (OrderItem.price), not today's. The
 * delivery address is shown only to the customer and the farmer, as on
 * their order pages; staff see the town.
 */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  const { id } = await params
  if (!user) redirect("/login")
  const orderId = Number(id)
  if (!Number.isInteger(orderId)) notFound()

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      customer: { select: { id: true, name: true } },
      items: {
        orderBy: { id: 'asc' },
        include: { product: { select: { name: true, unit: true, farmer: { select: { id: true, name: true } } } } },
      },
    },
  })
  if (!order) notFound()

  const farmer = order.items[0]?.product.farmer ?? null
  const isCustomer = user.id === order.customerId
  const isFarmer = farmer !== null && user.id === farmer.id
  const isStaff = user.role === 'admin' || user.role === 'manager'
  // Someone else's order looks like no order at all.
  if (!isCustomer && !isFarmer && !isStaff) notFound()

  const back = isCustomer ? '/customer/orders' : isFarmer ? '/farmer/orders' : '/dashboard/orders'
  const total = Number(order.totalAmount)
  const expected = order.expectedOn && ['pending', 'confirmed', 'shipped'].includes(order.status)
    ? fmtExpected(order.expectedOn.toISOString().slice(0, 10))
    : null
  const pickup = order.deliveryMethod === 'pickup'

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 print:p-0 print:max-w-none">
      <div className="flex items-center justify-between gap-3 mb-6 print:hidden">
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-paddy">
          <ArrowLeft size={16} aria-hidden="true" /> Back to orders
        </Link>
        <PrintButton label="Print receipt" />
      </div>

      <article className="bg-white border border-gray-200 rounded-card p-6 sm:p-10 print:border-0 print:rounded-none print:p-0 text-sm text-gray-800">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-soil pb-5">
          <div>
            <p className="font-display text-3xl font-bold text-soil leading-none">MaVeFaCo</p>
            <p className="mt-1 text-gray-600">Mayon Vegetable Farmers Agriculture Cooperative</p>
            <p className="text-gray-600">Brgy. Buang, Tabaco City, Albay</p>
          </div>
          <div className="sm:text-right print:text-right">
            <h1 className="font-display text-2xl font-bold text-soil leading-none">Order receipt</h1>
            <p className="mt-2 font-semibold">Order #{order.id}</p>
            <p className="text-gray-600">{fmtPlaced(order.createdAt)}</p>
            <p className={`mt-1 font-semibold ${order.status === 'cancelled' ? 'text-red-700' : 'text-paddy-deep'}`}>
              {STATUS_LABELS[order.status] ?? order.status}
            </p>
          </div>
        </header>

        <section className="grid sm:grid-cols-2 print:grid-cols-2 gap-5 py-5 border-b border-gray-200">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Customer</p>
            <p className="mt-1 font-medium text-soil">{order.customer.name}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Farmer</p>
            <p className="mt-1 font-medium text-soil">{farmer?.name ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{pickup ? 'Pickup' : 'Delivery'}</p>
            {pickup ? (
              <p className="mt-1">Picked up from the farmer</p>
            ) : (
              <>
                {order.deliveryTown && <p className="mt-1 font-medium">{order.deliveryTown}</p>}
                {(isCustomer || isFarmer) && order.deliveryAddress && (
                  <p className="text-gray-600 break-words">{order.deliveryAddress}</p>
                )}
              </>
            )}
            {expected && <p className="mt-1">{pickup ? 'Ready on' : 'Expected'} {expected}</p>}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Payment</p>
            <p className="mt-1 font-medium">{PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
            {order.paymentMethod === 'gcash' && (
              <>
                <p className="text-gray-600">{PAYMENT_STATUS_LABELS[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}</p>
                {order.gcashReference && <p className="text-gray-600">Reference <span className="font-mono">{order.gcashReference}</span></p>}
                {order.refundReference && <p className="text-gray-600">Refund reference <span className="font-mono">{order.refundReference}</span></p>}
              </>
            )}
          </div>
        </section>

        <table className="w-full mt-5">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 border-b border-gray-200">
              <th className="pb-2 font-semibold">Item</th>
              <th className="pb-2 font-semibold text-right">Quantity</th>
              <th className="pb-2 font-semibold text-right">Price</th>
              <th className="pb-2 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => {
              const price = Number(item.price)
              return (
                <tr key={item.id} className="border-b border-gray-100">
                  <td className="py-2.5 pr-3">{item.product.name}</td>
                  <td className="py-2.5 text-right tabular whitespace-nowrap">{fmtQty(item.quantity)} {item.product.unit}</td>
                  <td className="py-2.5 text-right tabular whitespace-nowrap">{peso(price)} / {item.product.unit}</td>
                  <td className="py-2.5 text-right tabular">{peso(price * item.quantity)}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="pt-4 text-right font-semibold text-soil">Total</td>
              <td className="pt-4 text-right font-display text-2xl font-bold text-soil tabular">{peso(total)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="mt-8 pt-4 border-t border-gray-200 text-xs text-gray-500 space-y-1">
          <p>
            A record of an order placed on the MaVeFaCo Marketplace. Payment goes straight to the farmer, in cash or
            by GCash; the cooperative does not hold it.
          </p>
          <p>This is not an official receipt for tax purposes.</p>
        </footer>
      </article>
    </div>
  )
}
