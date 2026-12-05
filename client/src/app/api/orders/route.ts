import { prisma } from '@/lib/prisma'
import { getActiveAuthUser } from '@/lib/getActiveAuthUser'
import { NextRequest, NextResponse } from 'next/server'
import { orderSchema } from '@/validators/order'
import { ROLES } from '@/lib/roles'
import { isValidQuantity, unitStep } from '@/lib/units'
import { deliveryMinimumMessage, deliveryShortfall } from '@/lib/deliveryMinimum'
import { DELIVERY_AREA_TEXT } from '@/lib/deliveryArea'

export async function POST(req: NextRequest) {
  const user = await getActiveAuthUser(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Buying is for customer accounts only; farmers sell and staff administer.
  if (user.role !== ROLES.CUSTOMER)
    return NextResponse.json({ error: 'Only customer accounts can place orders' }, { status: 403 })

  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const parsed = orderSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }
  const { items, paymentMethod, deliveryMethod } = parsed.data

  try {
    const order = await prisma.$transaction(async (tx) => {
      const productIds = items.map(i => i.productId)
      const products = await tx.product.findMany({ where: { id: { in: productIds } } })

      for (const item of items) {
        const product = products.find(p => p.id === item.productId)
        if (!product) throw new Error(`Product ${item.productId} not found`)
        if (!product.approved || product.archivedAt) throw new Error(`"${product.name}" is no longer available`)
        if (!isValidQuantity(item.quantity, product.unit)) {
          throw new Error(unitStep(product.unit) === 1
            ? `"${product.name}" is sold in whole numbers (per ${product.unit})`
            : `"${product.name}" is sold in steps of ${unitStep(product.unit)} ${product.unit}`)
        }
        if (product.stock < item.quantity) {
          throw new Error(`Insufficient stock for "${product.name}" (only ${product.stock} left)`)
        }
      }

      const farmerIds = new Set(products.map(p => p.farmerId))
      if (farmerIds.size > 1) {
        throw new Error('All items in an order must be from the same farmer')
      }

      // GCash goes straight to the farmer, so they must have set it up.
      if (paymentMethod === 'gcash') {
        const farmer = await tx.user.findUnique({ where: { id: products[0].farmerId }, select: { gcashName: true, gcashNumber: true } })
        if (!farmer?.gcashName || !farmer.gcashNumber)
          throw new Error("GCash is unavailable: this farmer hasn't set up GCash. Choose Cash.")
      }

      // Delivery goes to the customer's saved spot, which must be in the area.
      let deliverTo = {}
      if (deliveryMethod === 'delivery') {
        const me = await tx.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { deliveryLat: true, deliveryLng: true, deliveryAddress: true, deliveryTown: true },
        })
        if (me.deliveryLat === null || me.deliveryLng === null || !me.deliveryAddress)
          throw new Error('Set your delivery location first, or choose Pickup')
        if (!me.deliveryTown)
          throw new Error(`Delivery is only within ${DELIVERY_AREA_TEXT}. Your saved location is outside it, so choose Pickup.`)
        deliverTo = me
      }

      const totalAmount = items.reduce((sum, item) => {
        const product = products.find(p => p.id === item.productId)!
        return sum + Number(product.price) * item.quantity
      }, 0)

      // The farmer's delivery minimum, in pesos; pickup orders have none.
      if (deliveryMethod === 'delivery') {
        const farmer = await tx.user.findUnique({ where: { id: products[0].farmerId }, select: { name: true, deliveryMinimum: true } })
        const minimum = farmer?.deliveryMinimum ? Number(farmer.deliveryMinimum) : null
        if (minimum && deliveryShortfall(minimum, totalAmount) > 0)
          throw new Error(deliveryMinimumMessage(farmer!.name, minimum, totalAmount))
      }

      const created = await tx.order.create({
        data: {
          customerId: user.id,
          totalAmount,
          status: 'pending',
          paymentMethod,
          deliveryMethod,
          ...deliverTo,
          items: {
            create: items.map(item => {
              const product = products.find(p => p.id === item.productId)!
              return {
                productId: item.productId,
                quantity: item.quantity,
                price: product.price,
              }
            }),
          },
        },
      })

      for (const item of items) {
        const { count } = await tx.product.updateMany({
          where: { id: item.productId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        })
        if (count === 0) {
          const product = products.find(p => p.id === item.productId)!
          throw new Error(`Insufficient stock for "${product.name}" — someone else just bought it`)
        }
      }

      await tx.auditLog.create({
        data: {
          action: 'CREATE_ORDER',
          entityType: 'ORDER',
          entityId: created.id,
          userId: user.id,
        },
      })

      return created
    })

    return NextResponse.json({ ...order, totalAmount: Number(order.totalAmount) }, { status: 201 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to place order'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
