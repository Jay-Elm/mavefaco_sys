import { describe, expect, it } from 'vitest'
import { deliveryMinimumMessage, deliveryMinimumNote, deliveryShortfall } from './deliveryMinimum'

describe('delivery minimum', () => {
  it('counts what a delivery order still needs', () => {
    expect(deliveryShortfall(300, 160)).toBe(140)
    expect(deliveryShortfall(300, 300)).toBe(0)
    expect(deliveryShortfall(300, 412.5)).toBe(0)
    expect(deliveryShortfall(null, 10)).toBe(0)
    expect(deliveryShortfall(0, 10)).toBe(0)
    expect(deliveryShortfall(100, 99.99)).toBe(0.01)
  })

  it('says it the same way in the cart and at checkout', () => {
    expect(deliveryMinimumMessage('Mario Santos', 300, 160)).toBe('Mario Santos delivers orders of ₱300.00 or more. Add ₱140.00 more, or choose Pickup.')
    expect(deliveryMinimumNote(250)).toBe('Delivers orders of ₱250.00 or more')
    expect(deliveryMinimumNote(null)).toBeNull()
  })
})
