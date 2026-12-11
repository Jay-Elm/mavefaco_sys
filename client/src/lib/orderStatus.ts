// How an order moves and how its status reads, for delivery and pickup.
//
// The stored statuses are the same for both (pending, confirmed, shipped,
// delivered, cancelled). On a pickup order "shipped" means the order is ready
// at the stall and "delivered" that the customer picked it up, so the labels
// follow the delivery method. A pickup order may also go straight from
// confirmed to delivered, for a customer who collects it on the spot.

export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

const isPickup = (deliveryMethod: string) => deliveryMethod !== 'delivery'

/** The status as a person reads it: "Ready for pickup" rather than "shipped". */
export function orderStatusLabel(status: string, deliveryMethod: string): string {
  if (isPickup(deliveryMethod)) {
    if (status === 'shipped') return 'Ready for pickup'
    if (status === 'delivered') return 'Picked up'
  }
  return status.charAt(0).toUpperCase() + status.slice(1)
}

/** The forward moves a farmer (or manager, with `staff`) may make. */
export function nextOrderStatuses(status: string, deliveryMethod: string, staff = false): OrderStatus[] {
  switch (status) {
    case 'pending':
      return ['confirmed', 'cancelled']
    case 'confirmed':
      return isPickup(deliveryMethod) ? ['shipped', 'delivered', 'cancelled'] : ['shipped', 'cancelled']
    case 'shipped':
      return staff ? ['delivered', 'cancelled'] : ['delivered']
    default:
      return []
  }
}

/** The button that makes a move, worded for delivery or pickup. */
export function orderActionLabel(next: string, deliveryMethod: string, staff = false): string {
  const pickup = isPickup(deliveryMethod)
  switch (next) {
    case 'confirmed':
      return staff ? 'Confirm' : 'Accept'
    case 'shipped':
      return pickup ? 'Ready for Pickup' : 'Mark Shipped'
    case 'delivered':
      return pickup ? 'Mark Picked Up' : 'Mark Delivered'
    default:
      return 'Cancel'
  }
}

/** Moves that hand the order over (or announce it is ready) wait for a GCash payment. */
export const handsOver = (next: string) => next === 'shipped' || next === 'delivered'

/** Badge colours for each stored status. */
export const ORDER_STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-shoot text-paddy-deep',
  cancelled: 'bg-red-100 text-red-600',
}
