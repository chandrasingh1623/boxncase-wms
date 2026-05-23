import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'
import { Prisma, TransactionType } from '@/app/generated/prisma/client'
import * as shipstation from '@/src/lib/shipstation'
import { auth } from '@/src/lib/auth'
import { depleteBatchesFEFO } from '@/src/lib/inventory'

interface PurchaseRequest {
  orderId: string
  rateId: string // ShipStation rate ID from rates response
  carrier?: string // carrier name for display
  serviceCode?: string
  serviceName?: string
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = session.user.id

    const body: PurchaseRequest = await request.json()

    if (!body.orderId || !body.rateId) {
      return NextResponse.json(
        { error: 'Missing required fields: orderId, rateId' },
        { status: 400 }
      )
    }

    if (!shipstation.isConfigured()) {
      return NextResponse.json(
        { error: 'ShipStation is not configured. Set SHIPSTATION_API_KEY in environment variables.' },
        { status: 500 }
      )
    }

    const tenantId = session.user.tenantId

    const order = await prisma.order.findFirst({
      where: { id: body.orderId, tenantId },
      include: {
        orderItems: {
          include: {
            product: true,
          },
        },
      },
    })

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    if (order.status === 'SHIPPED') {
      return NextResponse.json({ error: 'Order already shipped' }, { status: 400 })
    }

    if (order.status === 'CANCELLED') {
      return NextResponse.json({ error: 'Cannot ship a cancelled order' }, { status: 400 })
    }

    // Check stock availability
    const stockIssues: string[] = []
    for (const item of order.orderItems) {
      if (!item.product) {
        stockIssues.push(`${item.name}: Product not in system`)
        continue
      }
      if (item.product.currentStock < item.quantity) {
        stockIssues.push(`${item.name}: Need ${item.quantity}, only ${item.product.currentStock} in stock`)
      }
    }

    if (stockIssues.length > 0) {
      return NextResponse.json(
        { error: 'Stock issues', details: stockIssues },
        { status: 400 }
      )
    }

    console.log(`[Purchase] Purchasing label for order ${order.orderNumber}`)

    const result = await shipstation.createLabelFromRate(body.rateId)

    if (result.error || !result.label) {
      return NextResponse.json(
        { error: result.error || 'Failed to purchase shipping label via ShipStation' },
        { status: 502 }
      )
    }

    const shipmentResult = {
      labelId: result.label.labelId,
      trackingNumber: result.label.trackingNumber,
      labelUrl: result.label.labelPdfUrl || result.label.labelDownloadUrl,
      labelFormat: 'PDF',
      cost: result.label.cost,
      currency: result.label.currency,
      carrier: body.carrier || result.label.carrierCode,
      service: body.serviceName || result.label.serviceCode,
    }

    console.log(`[Purchase] Label purchased: ${shipmentResult.trackingNumber}`)

    // Atomic DB transaction: create shipment, decrement inventory, mark order shipped
    const dbResult = await prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.create({
        data: {
          tenantId,
          orderId: order.id,
          carrier: shipmentResult.carrier,
          service: shipmentResult.service,
          trackingNumber: shipmentResult.trackingNumber,
          labelUrl: shipmentResult.labelUrl,
          labelData: shipmentResult.labelId, // Store ShipStation label_id for voiding
          labelFormat: shipmentResult.labelFormat,
          shipmentCost: new Prisma.Decimal(shipmentResult.cost),
          shippedByUserId: userId,
        },
      })

      for (const item of order.orderItems) {
        if (!item.product) continue

        await tx.product.update({
          where: { id: item.product.id },
          data: {
            currentStock: {
              decrement: item.quantity,
            },
          },
        })

        await tx.inventoryTransaction.create({
          data: {
            tenantId,
            productId: item.product.id,
            quantity: -item.quantity,
            type: TransactionType.SHIPPED,
            notes: `Shipped for order ${order.orderNumber} via ${shipmentResult.carrier}`,
            userId,
          },
        })

        // Deplete batches using FEFO
        await depleteBatchesFEFO(tx, item.product.id, item.quantity)
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'SHIPPED' },
      })

      return shipment
    })

    console.log(`[Purchase] Order ${order.orderNumber} marked as shipped`)

    return NextResponse.json({
      success: true,
      shipment: {
        id: dbResult.id,
        trackingNumber: shipmentResult.trackingNumber,
        labelUrl: shipmentResult.labelUrl,
        carrier: shipmentResult.carrier,
        service: shipmentResult.service,
        cost: shipmentResult.cost,
        currency: shipmentResult.currency,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Purchase] Error:', message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
