/**
 * A farmer may set the least a delivery order must come to, in pesos.
 * Pickup orders have no minimum. Shared by the cart and checkout so both
 * say the same thing.
 */

const peso = (n: number) => `₱${n.toFixed(2)}`

/** How much more a delivery order needs, in pesos (0 when it's enough or there's no minimum). */
export function deliveryShortfall(minimum: number | null | undefined, subtotal: number): number {
  if (!minimum || minimum <= 0) return 0
  const short = Math.round((minimum - subtotal) * 100) / 100
  return short > 0 ? short : 0
}

/** "Mario Santos delivers orders of ₱300.00 or more. Add ₱140.00 more, or choose Pickup." */
export function deliveryMinimumMessage(farmerName: string, minimum: number, subtotal: number): string {
  return `${farmerName} delivers orders of ${peso(minimum)} or more. Add ${peso(deliveryShortfall(minimum, subtotal))} more, or choose Pickup.`
}

/** "Delivers orders of ₱300.00 or more", or null when the farmer has no minimum. */
export function deliveryMinimumNote(minimum: number | null | undefined): string | null {
  return minimum && minimum > 0 ? `Delivers orders of ${peso(minimum)} or more` : null
}
