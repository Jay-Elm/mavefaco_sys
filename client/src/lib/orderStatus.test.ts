import { describe, expect, it } from 'vitest'
import { nextOrderStatuses, orderActionLabel, orderStatusLabel } from './orderStatus'

describe('order status for pickup and delivery', () => {
  it('reads shipped and delivered as ready and picked up on a pickup order', () => {
    expect(orderStatusLabel('shipped', 'pickup')).toBe('Ready for pickup')
    expect(orderStatusLabel('delivered', 'pickup')).toBe('Picked up')
    expect(orderStatusLabel('shipped', 'delivery')).toBe('Shipped')
    expect(orderStatusLabel('pending', 'pickup')).toBe('Pending')
  })

  it('lets a confirmed pickup order skip straight to picked up', () => {
    expect(nextOrderStatuses('confirmed', 'pickup')).toEqual(['shipped', 'delivered', 'cancelled'])
    expect(nextOrderStatuses('confirmed', 'delivery')).toEqual(['shipped', 'cancelled'])
    expect(nextOrderStatuses('shipped', 'delivery')).toEqual(['delivered'])
    expect(nextOrderStatuses('shipped', 'delivery', true)).toEqual(['delivered', 'cancelled'])
    expect(nextOrderStatuses('delivered', 'pickup')).toEqual([])
  })

  it('words the buttons for the delivery method', () => {
    expect(orderActionLabel('shipped', 'pickup')).toBe('Ready for Pickup')
    expect(orderActionLabel('delivered', 'pickup')).toBe('Mark Picked Up')
    expect(orderActionLabel('shipped', 'delivery')).toBe('Mark Shipped')
    expect(orderActionLabel('confirmed', 'delivery', true)).toBe('Confirm')
  })
})
