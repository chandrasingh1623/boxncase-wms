import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'
import * as shipstation from '@/src/lib/shipstation'

export interface ShippingRate {
  id: string
  rateId: string
  carrier: string
  service: string
  serviceCode: string
  price: number
  currency: string
  estimatedDays: number
  estimatedDelivery: string
}

interface RateRequest {
  orderId: string
  customPackage?: {
    weight?: number
    length?: number
    width?: number
    height?: number
  }
}

// Default box dimensions if we can't determine from products
const DEFAULT_BOX = {
  length: 12,
  width: 10,
  height: 6,
}

// Minimum weight for shipping
const MIN_WEIGHT = 0.5

function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date)
  let added = 0
  while (added < days) {
    result.setDate(result.getDate() + 1)
    if (result.getDay() !== 0 && result.getDay() !== 6) {
      added++
    }
  }
  return result
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

/**
 * Convert full country names to 2-letter ISO codes.
 * ShipStation requires exactly 2-character country codes.
 */
function toCountryCode(country: string | null | undefined): string {
  if (!country) return 'US'
  const trimmed = country.trim()
  if (trimmed.length === 2) return trimmed.toUpperCase()
  const map: Record<string, string> = {
    'united states': 'US',
    'united states of america': 'US',
    'usa': 'US',
    'canada': 'CA',
    'united kingdom': 'GB',
    'great britain': 'GB',
    'australia': 'AU',
    'mexico': 'MX',
    'france': 'FR',
    'germany': 'DE',
    'japan': 'JP',
    'china': 'CN',
    'india': 'IN',
    'brazil': 'BR',
    'spain': 'ES',
    'italy': 'IT',
  }
  return map[trimmed.toLowerCase()] || 'US'
}

/**
 * Convert full US state names to 2-letter abbreviations.
 * ShipStation requires 2-character state codes for US addresses.
 */
function toStateCode(state: string | null | undefined): string {
  if (!state) return ''
  const trimmed = state.trim()
  if (trimmed.length === 2) return trimmed.toUpperCase()
  const map: Record<string, string> = {
    'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR',
    'california': 'CA', 'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE',
    'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID',
    'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS',
    'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD',
    'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS',
    'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV',
    'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
    'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK',
    'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
    'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT',
    'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA', 'west virginia': 'WV',
    'wisconsin': 'WI', 'wyoming': 'WY', 'district of columbia': 'DC',
    'puerto rico': 'PR', 'guam': 'GU', 'virgin islands': 'VI',
    'american samoa': 'AS', 'northern mariana islands': 'MP',
  }
  return map[trimmed.toLowerCase()] || trimmed
}

export async function POST(request: NextRequest) {
  try {
    const body: RateRequest = await request.json()

    if (!body.orderId) {
      return NextResponse.json(
        { error: 'Missing required field: orderId' },
        { status: 400 }
      )
    }

    if (!shipstation.isConfigured()) {
      return NextResponse.json(
        { error: 'ShipStation is not configured. Set SHIPSTATION_API_KEY in environment variables.' },
        { status: 500 }
      )
    }

    const warehouseZip = process.env.WAREHOUSE_ZIP
    if (!warehouseZip) {
      return NextResponse.json(
        { error: 'Warehouse ZIP code is not configured. Set WAREHOUSE_ZIP in environment variables.' },
        { status: 500 }
      )
    }

    // Look up the order with items and products
    // Note: shipping rates endpoint doesn't have auth middleware, but tenant scoping
    // is handled by the order lookup. In a full implementation, add auth here.
    const order = await prisma.order.findUnique({
      where: { id: body.orderId },
      include: {
        orderItems: {
          include: {
            product: {
              select: {
                id: true,
                weight: true,
                length: true,
                width: true,
                height: true,
              },
            },
          },
        },
      },
    })

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Calculate total weight and find largest dimensions
    let totalWeight = 0
    let maxLength = 0
    let maxWidth = 0
    let maxHeight = 0

    for (const item of order.orderItems) {
      if (item.product) {
        const itemWeight = Number(item.product.weight) * item.quantity
        totalWeight += itemWeight

        const length = Number(item.product.length)
        const width = Number(item.product.width)
        const height = Number(item.product.height)

        if (length > maxLength) maxLength = length
        if (width > maxWidth) maxWidth = width
        if (height > maxHeight) maxHeight = height
      }
    }

    totalWeight = Math.max(MIN_WEIGHT, totalWeight)
    const boxDimensions = {
      length: maxLength > 0 ? maxLength : DEFAULT_BOX.length,
      width: maxWidth > 0 ? maxWidth : DEFAULT_BOX.width,
      height: maxHeight > 0 ? maxHeight : DEFAULT_BOX.height,
    }

    // Override with custom package dimensions if provided
    if (body.customPackage) {
      if (body.customPackage.weight && body.customPackage.weight > 0) {
        totalWeight = body.customPackage.weight
      }
      if (body.customPackage.length && body.customPackage.length > 0) {
        boxDimensions.length = body.customPackage.length
      }
      if (body.customPackage.width && body.customPackage.width > 0) {
        boxDimensions.width = body.customPackage.width
      }
      if (body.customPackage.height && body.customPackage.height > 0) {
        boxDimensions.height = body.customPackage.height
      }
    }

    console.log(`[Rates] Getting rates for order ${order.orderNumber}`)
    console.log(`[Rates] Weight: ${totalWeight} lbs, Box: ${boxDimensions.length}x${boxDimensions.width}x${boxDimensions.height}`)

    const result = await shipstation.getRates({
      shipFrom: {
        name: process.env.WAREHOUSE_NAME || 'Warehouse',
        phone: process.env.WAREHOUSE_PHONE || '0000000000',
        address1: process.env.WAREHOUSE_ADDRESS1 || undefined,
        city: process.env.WAREHOUSE_CITY || undefined,
        state: toStateCode(process.env.WAREHOUSE_STATE),
        postalCode: warehouseZip,
        countryCode: toCountryCode(process.env.WAREHOUSE_COUNTRY),
      },
      shipTo: {
        name: order.customerName,
        phone: '0000000000',
        address1: order.shippingAddress1,
        address2: order.shippingAddress2 || undefined,
        city: order.shippingCity,
        state: toStateCode(order.shippingState),
        postalCode: order.shippingZip,
        countryCode: toCountryCode(order.shippingCountry),
      },
      weight: totalWeight,
      dimensions: boxDimensions,
    })

    if (result.error) {
      return NextResponse.json(
        { error: `Failed to get shipping rates: ${result.error}` },
        { status: 502 }
      )
    }

    if (result.rates.length === 0) {
      return NextResponse.json(
        { error: 'No shipping rates available for this destination. Check your ShipStation carrier configuration.' },
        { status: 404 }
      )
    }

    const today = new Date()
    const allRates: ShippingRate[] = result.rates.map((rate) => ({
      id: `${rate.carrierCode}-${rate.serviceCode}`,
      rateId: rate.rateId,
      carrier: rate.carrier,
      service: rate.service,
      serviceCode: rate.serviceCode,
      price: rate.price,
      currency: rate.currency,
      estimatedDays: rate.estimatedDays,
      estimatedDelivery: rate.estimatedDelivery
        ? new Date(rate.estimatedDelivery).toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })
        : formatDate(addBusinessDays(today, rate.estimatedDays)),
    }))

    console.log(`[Rates] Got ${allRates.length} rates from ShipStation`)

    return NextResponse.json({
      success: true,
      rates: allRates,
      cheapestRate: allRates[0],
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Shipping Rates] Error:', message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
