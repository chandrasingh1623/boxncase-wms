import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'
import { TransactionType } from '@/app/generated/prisma/client'
import * as shipstation from '@/src/lib/shipstation'
import { auth } from '@/src/lib/auth'

interface VoidRequest {
  shipmentId: string
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = session.user.id

    const body: VoidRequest = await request.json()

    if (!body.shipmentId) {
      return NextResponse.json(
        { error: 'Missing required field: shipmentId' },
        { status: 400 }
      )
    }

    const tenantId = session.user.tenantId

    // Look up the shipment with its order and items
    const shipment = await prisma.shipment.findFirst({
      where: { id: body.shipmentId, tenantId },
      include: {
        order: {
          include: {
            orderItems: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    })

    if (!shipment) {
      return NextResponse.json({ error: 'Shipment not found' }, { status: 404 })
    }

    // labelData stores the ShipStation label_id
    const labelId = shipment.labelData

    // Void the label on ShipStation if we have a label ID
    if (labelId && shipstation.isConfigured()) {
      const voidResult = await shipstation.voidLabel(labelId)

      if (voidResult.error) {
        return NextResponse.json(
          { error: `Failed to void label: ${voidResult.error}` },
          { status: 502 }
        )
      }

      if (!voidResult.approved) {
        return NextResponse.json(
          { error: `Label void was not approved: ${voidResult.message}` },
          { status: 400 }
        )
      }
    }

    console.log(`[Void] Voiding shipment ${shipment.id} for order ${shipment.order.orderNumber}`)

    // Atomic transaction: delete shipment, restore inventory, revert order status
    await prisma.$transaction(async (tx) => {
      // 1. Restore inventory for each item
      for (const item of shipment.order.orderItems) {
        if (!item.product) continue

        await tx.product.update({
          where: { id: item.product.id },
          data: {
            currentStock: {
              increment: item.quantity,
            },
          },
        })

        const restoredTx = await tx.inventoryTransaction.create({
          data: {
            tenantId,
            productId: item.product.id,
            quantity: item.quantity,
            type: TransactionType.ADJUSTED,
            notes: `Label voided for order ${shipment.order.orderNumber} — inventory restored`,
            userId,
          },
        })

        // Create a restoration batch (no expiration/lot since original batch is unknown)
        await tx.inventoryBatch.create({
          data: {
            tenantId,
            productId: item.product.id,
            quantity: item.quantity,
            transactionId: restoredTx.id,
          },
        })
      }

      // 2. Delete the shipment record
      await tx.shipment.delete({
        where: { id: shipment.id },
      })

      // 3. Set order back to PROCESSING
      await tx.order.update({
        where: { id: shipment.order.id },
        data: { status: 'PROCESSING' },
      })
    })

    console.log(`[Void] Shipment voided, order ${shipment.order.orderNumber} set back to PROCESSING`)

    return NextResponse.json({
      success: true,
      message: 'Label voided and inventory restored',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Void] Error:', message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
