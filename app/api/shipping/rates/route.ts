import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'
import * as ups from '@/src/lib/carriers/ups'
import * as fedex from '@/src/lib/carriers/fedex'
import * as usps from '@/src/lib/carriers/usps'

export interface ShippingRate {
  id: string
  carrier: 'UPS' | 'FedEx' | 'USPS'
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
    // Skip weekends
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

export async function POST(request: NextRequest) {
  try {
    const body: RateRequest = await request.json()

    if (!body.orderId) {
      return NextResponse.json(
        { error: 'Missing required field: orderId' },
        { status: 400 }
      )
    }

    // Look up the order with items and products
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

        // Track largest dimensions (we'd use largest box or calculate bin packing)
        const length = Number(item.product.length)
        const width = Number(item.product.width)
        const height = Number(item.product.height)

        if (length > maxLength) maxLength = length
        if (width > maxWidth) maxWidth = width
        if (height > maxHeight) maxHeight = height
      }
    }

    // Use defaults if we couldn't determine from products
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

    // Build ship-to address
    const shipTo = {
      city: order.shippingCity,
      state: order.shippingState,
      postalCode: order.shippingZip,
      countryCode: order.shippingCountry,
    }

    // Package info for all carriers
    const packages = [
      {
        weight: totalWeight,
        length: boxDimensions.length,
        width: boxDimensions.width,
        height: boxDimensions.height,
      },
    ]

    console.log(`[Rates] Getting rates for order ${order.orderNumber}`)
    console.log(`[Rates] Weight: ${totalWeight} lbs, Box: ${boxDimensions.length}x${boxDimensions.width}x${boxDimensions.height}`)

    // Call UPS, FedEx, and USPS simultaneously
    const [upsResult, fedexResult, uspsResult] = await Promise.allSettled([
      ups.isConfigured() ? ups.getRates({ shipTo, packages }) : Promise.resolve({ rates: [], error: 'UPS not configured' }),
      fedex.isConfigured() ? fedex.getRates({ shipTo, packages }) : Promise.resolve({ rates: [], error: 'FedEx not configured' }),
      usps.isConfigured() ? usps.getRates({ shipTo, packages }) : Promise.resolve({ rates: [], error: 'USPS not configured' }),
    ])

    const allRates: ShippingRate[] = []
    const errors: string[] = []
    const today = new Date()

    // Process UPS results
    if (upsResult.status === 'fulfilled') {
      if (upsResult.value.error) {
        errors.push(`UPS: ${upsResult.value.error}`)
      }
      for (const rate of upsResult.value.rates) {
        const estimatedDays = rate.businessDaysInTransit || estimateTransitDays(rate.serviceCode, 'UPS')
        allRates.push({
          id: `ups-${rate.serviceCode}`,
          carrier: 'UPS',
          service: rate.serviceName,
          serviceCode: rate.serviceCode,
          price: rate.totalCharge,
          currency: rate.currency,
          estimatedDays,
          estimatedDelivery: rate.estimatedDeliveryDate || formatDate(addBusinessDays(today, estimatedDays)),
        })
      }
    } else {
      errors.push(`UPS: ${upsResult.reason}`)
    }

    // Process FedEx results
    if (fedexResult.status === 'fulfilled') {
      if (fedexResult.value.error) {
        errors.push(`FedEx: ${fedexResult.value.error}`)
      }
      for (const rate of fedexResult.value.rates) {
        const estimatedDays = rate.transitDays || estimateTransitDays(rate.serviceCode, 'FedEx')
        allRates.push({
          id: `fedex-${rate.serviceCode}`,
          carrier: 'FedEx',
          service: rate.serviceName,
          serviceCode: rate.serviceCode,
          price: rate.totalCharge,
          currency: rate.currency,
          estimatedDays,
          estimatedDelivery: rate.deliveryDate || formatDate(addBusinessDays(today, estimatedDays)),
        })
      }
    } else {
      errors.push(`FedEx: ${fedexResult.reason}`)
    }

    // Process USPS results
    if (uspsResult.status === 'fulfilled') {
      if (uspsResult.value.error) {
        errors.push(`USPS: ${uspsResult.value.error}`)
      }
      for (const rate of uspsResult.value.rates) {
        const estimatedDays = rate.deliveryDays || estimateTransitDays(rate.serviceCode, 'USPS')
        allRates.push({
          id: `usps-${rate.serviceCode}`,
          carrier: 'USPS',
          service: rate.serviceName,
          serviceCode: rate.serviceCode,
          price: rate.totalCharge,
          currency: rate.currency || 'USD',
          estimatedDays,
          estimatedDelivery: formatDate(addBusinessDays(today, estimatedDays)),
        })
      }
    } else {
      errors.push(`USPS: ${uspsResult.reason}`)
    }

    // If no rates at all, return error
    if (allRates.length === 0) {
      // If carriers aren't configured, return mock data for development
      if (!ups.isConfigured() && !fedex.isConfigured() && !usps.isConfigured()) {
        console.log('[Rates] No carriers configured, returning mock rates')
        const mockRates = generateMockRates(totalWeight, today)
        return NextResponse.json({
          success: true,
          rates: mockRates,
          cheapestRate: mockRates[0],
          mock: true,
          errors: ['No carriers configured - using mock data'],
        })
      }

      return NextResponse.json(
        {
          success: false,
          error: 'Unable to get shipping rates',
          details: errors,
        },
        { status: 500 }
      )
    }

    // Sort by price ascending
    allRates.sort((a, b) => a.price - b.price)

    console.log(`[Rates] Got ${allRates.length} rates (UPS: ${allRates.filter(r => r.carrier === 'UPS').length}, FedEx: ${allRates.filter(r => r.carrier === 'FedEx').length}, USPS: ${allRates.filter(r => r.carrier === 'USPS').length})`)

    return NextResponse.json({
      success: true,
      rates: allRates,
      cheapestRate: allRates[0],
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Shipping Rates] Error:', message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

// Estimate transit days based on service code
function estimateTransitDays(serviceCode: string, carrier: string): number {
  if (carrier === 'UPS') {
    const upsEstimates: Record<string, number> = {
      '01': 1, // Next Day Air
      '02': 2, // 2nd Day Air
      '03': 5, // Ground
      '12': 3, // 3 Day Select
      '13': 1, // Next Day Air Saver
      '14': 1, // Next Day Air Early
      '59': 2, // 2nd Day Air A.M.
    }
    return upsEstimates[serviceCode] || 5
  }

  if (carrier === 'FedEx') {
    const fedexEstimates: Record<string, number> = {
      FEDEX_GROUND: 5,
      FEDEX_HOME_DELIVERY: 5,
      GROUND_HOME_DELIVERY: 5,
      FEDEX_EXPRESS_SAVER: 3,
      FEDEX_2_DAY: 2,
      FEDEX_2_DAY_AM: 2,
      STANDARD_OVERNIGHT: 1,
      PRIORITY_OVERNIGHT: 1,
      FIRST_OVERNIGHT: 1,
    }
    return fedexEstimates[serviceCode] || 5
  }

  if (carrier === 'USPS') {
    const uspsEstimates: Record<string, number> = {
      PRIORITY_MAIL_EXPRESS: 1,
      PRIORITY_MAIL: 3,
      FIRST_CLASS_MAIL: 3,
      USPS_GROUND_ADVANTAGE: 5,
      PARCEL_SELECT: 7,
      MEDIA_MAIL: 8,
    }
    return uspsEstimates[serviceCode] || 5
  }

  return 5
}

// Generate mock rates for development when no carriers are configured
function generateMockRates(weight: number, today: Date): ShippingRate[] {
  const weightMultiplier = Math.max(1, weight / 2)

  const rates: ShippingRate[] = [
    {
      id: 'ups-03',
      carrier: 'UPS',
      service: 'UPS Ground',
      serviceCode: '03',
      price: Math.round(8.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 5,
      estimatedDelivery: formatDate(addBusinessDays(today, 5)),
    },
    {
      id: 'ups-02',
      carrier: 'UPS',
      service: 'UPS 2nd Day Air',
      serviceCode: '02',
      price: Math.round(24.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 2,
      estimatedDelivery: formatDate(addBusinessDays(today, 2)),
    },
    {
      id: 'ups-01',
      carrier: 'UPS',
      service: 'UPS Next Day Air',
      serviceCode: '01',
      price: Math.round(39.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 1,
      estimatedDelivery: formatDate(addBusinessDays(today, 1)),
    },
    {
      id: 'fedex-FEDEX_GROUND',
      carrier: 'FedEx',
      service: 'FedEx Ground',
      serviceCode: 'FEDEX_GROUND',
      price: Math.round(9.49 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 5,
      estimatedDelivery: formatDate(addBusinessDays(today, 5)),
    },
    {
      id: 'fedex-FEDEX_2_DAY',
      carrier: 'FedEx',
      service: 'FedEx 2Day',
      serviceCode: 'FEDEX_2_DAY',
      price: Math.round(22.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 2,
      estimatedDelivery: formatDate(addBusinessDays(today, 2)),
    },
    {
      id: 'fedex-PRIORITY_OVERNIGHT',
      carrier: 'FedEx',
      service: 'FedEx Priority Overnight',
      serviceCode: 'PRIORITY_OVERNIGHT',
      price: Math.round(42.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 1,
      estimatedDelivery: formatDate(addBusinessDays(today, 1)),
    },
    {
      id: 'usps-USPS_GROUND_ADVANTAGE',
      carrier: 'USPS',
      service: 'USPS Ground Advantage',
      serviceCode: 'USPS_GROUND_ADVANTAGE',
      price: Math.round(7.49 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 5,
      estimatedDelivery: formatDate(addBusinessDays(today, 5)),
    },
    {
      id: 'usps-PRIORITY_MAIL',
      carrier: 'USPS',
      service: 'USPS Priority Mail',
      serviceCode: 'PRIORITY_MAIL',
      price: Math.round(12.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 3,
      estimatedDelivery: formatDate(addBusinessDays(today, 3)),
    },
    {
      id: 'usps-PRIORITY_MAIL_EXPRESS',
      carrier: 'USPS',
      service: 'USPS Priority Mail Express',
      serviceCode: 'PRIORITY_MAIL_EXPRESS',
      price: Math.round(29.99 * weightMultiplier * 100) / 100,
      currency: 'USD',
      estimatedDays: 1,
      estimatedDelivery: formatDate(addBusinessDays(today, 1)),
    },
  ]

  return rates.sort((a, b) => a.price - b.price)
}
