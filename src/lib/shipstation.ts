/**
 * ShipStation API V2 — Unified Shipping
 *
 * Single API for all carriers (UPS, FedEx, USPS, DHL, etc.)
 * Carriers are configured in the ShipStation dashboard.
 *
 * Base URL: https://api.shipstation.com
 * Auth: API-Key header
 * Docs: https://docs.shipstation.com
 *
 * Required environment variable:
 *   - SHIPSTATION_API_KEY
 */

const BASE_URL = 'https://api.shipstation.com'

export function isConfigured(): boolean {
  return !!process.env.SHIPSTATION_API_KEY
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const apiKey = process.env.SHIPSTATION_API_KEY
  if (!apiKey) {
    throw new Error('SHIPSTATION_API_KEY is not set')
  }

  const url = `${BASE_URL}${endpoint}`

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'API-Key': apiKey,
      ...options.headers,
    },
  })

  if (!response.ok) {
    let errorBody: unknown
    try {
      errorBody = await response.json()
    } catch {
      errorBody = await response.text()
    }
    console.error(`[ShipStation] API Error ${response.status}:`, errorBody)
    throw new ShipStationError(
      `ShipStation API error: ${response.status} ${response.statusText}`,
      response.status,
      errorBody
    )
  }

  return response.json()
}

export class ShipStationError extends Error {
  status: number
  details?: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ShipStationError'
    this.status = status
    this.details = details
  }
}

// ============================================================================
// Rates — POST /v2/rates
//
// Returns rate quotes with rate_id for each, which can be used to purchase
// a label via POST /v2/labels/rates/{rate_id}
// ============================================================================

interface ShipStationAddress {
  name?: string
  phone?: string
  address_line1?: string
  address_line2?: string
  city_locality?: string
  state_province?: string
  postal_code: string
  country_code: string
  address_residential_indicator?: 'yes' | 'no' | 'unknown'
}

interface ShipStationWeight {
  value: number
  unit: 'pound' | 'ounce' | 'gram' | 'kilogram'
}

interface ShipStationDimensions {
  unit: 'inch' | 'centimeter'
  length: number
  width: number
  height: number
}

interface ShipStationRatesRequest {
  rate_options: {
    carrier_ids: string[]
  }
  shipment: {
    validate_address?: string
    ship_from: ShipStationAddress
    ship_to: ShipStationAddress
    packages: Array<{
      weight: ShipStationWeight
      dimensions?: ShipStationDimensions
    }>
  }
}

interface ShipStationRate {
  rate_id: string
  rate_type: 'check' | 'shipment'
  carrier_id: string
  carrier_code: string
  carrier_nickname: string
  carrier_friendly_name: string
  service_type: string
  service_code: string
  package_type: string
  shipping_amount: { currency: string; amount: number }
  insurance_amount: { currency: string; amount: number }
  confirmation_amount: { currency: string; amount: number }
  other_amount: { currency: string; amount: number }
  delivery_days: number | null
  estimated_delivery_date: string | null
  carrier_delivery_days: string | null
  ship_date: string | null
  negotiated_rate: boolean
  guaranteed_service: boolean
  trackable: boolean
  validation_status: string
  warning_messages: string[]
  error_messages: string[]
}

interface ShipStationRatesResponse {
  shipment_id: string
  carrier_id: string
  service_code: string | null
  ship_date: string
  created_at: string
  modified_at: string
  shipment_status: string
  ship_to: ShipStationAddress
  ship_from: ShipStationAddress
  return_to: ShipStationAddress
  total_weight: ShipStationWeight
  packages: Array<{
    weight: ShipStationWeight
    dimensions?: ShipStationDimensions
  }>
  rate_response: {
    rates: ShipStationRate[]
    invalid_rates: ShipStationRate[]
    rate_request_id: string
    shipment_id: string
    created_at: string
    status: string
    errors: Array<{ message: string }>
  }
}

export interface RateResult {
  rateId: string
  carrier: string
  carrierCode: string
  service: string
  serviceCode: string
  price: number
  currency: string
  estimatedDays: number
  estimatedDelivery: string | null
  guaranteed: boolean
}

/**
 * Get shipping rates from all configured carriers.
 *
 * Uses POST /v2/rates with full shipment details so the response
 * includes rate_id values that can be used to purchase labels.
 */
export async function getRates(params: {
  shipFrom: {
    name?: string
    address1?: string
    city?: string
    state?: string
    postalCode: string
    countryCode?: string
    phone?: string
  }
  shipTo: {
    name?: string
    phone?: string
    address1?: string
    address2?: string
    city?: string
    state?: string
    postalCode: string
    countryCode?: string
  }
  weight: number // lbs
  dimensions?: { length: number; width: number; height: number } // inches
}): Promise<{ rates: RateResult[]; error?: string }> {
  try {
    // Fetch all configured carrier IDs (required by the rates endpoint)
    const carriersResponse = await apiRequest<ShipStationCarriersResponse>('/v2/carriers')
    const carrierIds = carriersResponse.carriers.map((c) => c.carrier_id)

    if (carrierIds.length === 0) {
      return { rates: [], error: 'No carriers configured in ShipStation. Add carriers in your ShipStation dashboard.' }
    }

    console.log(`[ShipStation] Found ${carrierIds.length} carriers: ${carrierIds.join(', ')}`)

    const requestBody: ShipStationRatesRequest = {
      rate_options: {
        carrier_ids: carrierIds,
      },
      shipment: {
        validate_address: 'no_validation',
        ship_from: {
          name: params.shipFrom.name || 'Warehouse',
          phone: params.shipFrom.phone || '0000000000',
          address_line1: params.shipFrom.address1 || undefined,
          city_locality: params.shipFrom.city || undefined,
          state_province: params.shipFrom.state || undefined,
          postal_code: params.shipFrom.postalCode,
          country_code: params.shipFrom.countryCode || 'US',
        },
        ship_to: {
          name: params.shipTo.name || 'Customer',
          phone: params.shipTo.phone || '0000000000',
          address_line1: params.shipTo.address1 || undefined,
          address_line2: params.shipTo.address2 || undefined,
          city_locality: params.shipTo.city || undefined,
          state_province: params.shipTo.state || undefined,
          postal_code: params.shipTo.postalCode,
          country_code: params.shipTo.countryCode || 'US',
          address_residential_indicator: 'unknown',
        },
        packages: [
          {
            weight: {
              value: Math.max(0.1, params.weight),
              unit: 'pound',
            },
            ...(params.dimensions
              ? {
                  dimensions: {
                    unit: 'inch' as const,
                    length: Math.max(1, params.dimensions.length),
                    width: Math.max(1, params.dimensions.width),
                    height: Math.max(1, params.dimensions.height),
                  },
                }
              : {}),
          },
        ],
      },
    }

    console.log('[ShipStation] Requesting rates...', JSON.stringify(requestBody, null, 2))

    const response = await apiRequest<ShipStationRatesResponse>(
      '/v2/rates',
      {
        method: 'POST',
        body: JSON.stringify(requestBody),
      }
    )

    const validRates = response.rate_response.rates.filter(
      (r) => r.error_messages.length === 0
    )

    const rates: RateResult[] = validRates.map((r) => ({
      rateId: r.rate_id,
      carrier: r.carrier_friendly_name,
      carrierCode: r.carrier_code,
      service: r.service_type,
      serviceCode: r.service_code,
      price:
        r.shipping_amount.amount +
        r.insurance_amount.amount +
        r.confirmation_amount.amount +
        r.other_amount.amount,
      currency: r.shipping_amount.currency,
      estimatedDays: r.delivery_days ?? 5,
      estimatedDelivery: r.estimated_delivery_date,
      guaranteed: r.guaranteed_service,
    }))

    if (rates.length === 0 && response.rate_response.errors.length > 0) {
      const errMsg = response.rate_response.errors
        .map((e) => e.message)
        .join('; ')
      console.error('[ShipStation] Rate errors:', errMsg)
      return { rates: [], error: errMsg }
    }

    console.log(`[ShipStation] Got ${rates.length} rates`)
    return { rates: rates.sort((a, b) => a.price - b.price) }
  } catch (error) {
    let message =
      error instanceof Error ? error.message : 'Unknown ShipStation error'
    // Include ShipStation error details if available
    if (error instanceof ShipStationError && error.details) {
      const details = typeof error.details === 'string'
        ? error.details
        : JSON.stringify(error.details)
      message = `${message} — ${details}`
    }
    console.error('[ShipStation] Failed to get rates:', message)
    return { rates: [], error: message }
  }
}

// ============================================================================
// Labels — POST /v2/labels/rates/{rate_id}
//
// Purchases a label using a rate_id from the rates response.
// Returns tracking number and label download URLs.
// ============================================================================

interface ShipStationLabelResponse {
  label_id: string
  status: string
  shipment_id: string
  ship_date: string
  created_at: string
  shipment_cost: { currency: string; amount: number }
  insurance_cost: { currency: string; amount: number }
  tracking_number: string
  is_return_label: boolean
  is_international: boolean
  carrier_id: string
  carrier_code: string
  service_code: string
  package_code: string
  voided: boolean
  voided_at: string | null
  label_format: string
  label_layout: string
  trackable: boolean
  tracking_status: string
  label_download: {
    href: string
    pdf: string
    png: string
    zpl: string
  }
}

export interface LabelResult {
  labelId: string
  trackingNumber: string
  labelDownloadUrl: string
  labelPdfUrl: string
  labelPngUrl: string
  cost: number
  currency: string
  carrierCode: string
  serviceCode: string
}

/**
 * Purchase a shipping label using a rate_id from getRates().
 *
 * POST /v2/labels/rates/{rate_id}
 */
export async function createLabelFromRate(
  rateId: string,
  labelFormat: 'pdf' | 'png' | 'zpl' = 'pdf'
): Promise<{ label?: LabelResult; error?: string }> {
  try {
    console.log(`[ShipStation] Purchasing label for rate ${rateId}...`)

    const response = await apiRequest<ShipStationLabelResponse>(
      `/v2/labels/rates/${rateId}`,
      {
        method: 'POST',
        body: JSON.stringify({
          label_format: labelFormat,
          label_layout: '4x6',
          label_download_type: 'url',
        }),
      }
    )

    console.log(
      `[ShipStation] Label purchased: ${response.tracking_number}`
    )

    return {
      label: {
        labelId: response.label_id,
        trackingNumber: response.tracking_number,
        labelDownloadUrl: response.label_download.href,
        labelPdfUrl: response.label_download.pdf,
        labelPngUrl: response.label_download.png,
        cost: response.shipment_cost.amount,
        currency: response.shipment_cost.currency,
        carrierCode: response.carrier_code,
        serviceCode: response.service_code,
      },
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown ShipStation error'
    console.error('[ShipStation] Failed to purchase label:', message)
    return { error: message }
  }
}

// ============================================================================
// Void Label — PUT /v2/labels/{label_id}/void
// ============================================================================

interface ShipStationVoidResponse {
  approved: boolean
  message: string
}

/**
 * Void (cancel) a previously purchased shipping label.
 *
 * PUT /v2/labels/{label_id}/void
 */
export async function voidLabel(
  labelId: string
): Promise<{ approved: boolean; message: string; error?: string }> {
  try {
    console.log(`[ShipStation] Voiding label ${labelId}...`)

    const response = await apiRequest<ShipStationVoidResponse>(
      `/v2/labels/${labelId}/void`,
      { method: 'PUT' }
    )

    console.log(`[ShipStation] Void result: ${response.message}`)

    return {
      approved: response.approved,
      message: response.message,
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown ShipStation error'
    console.error('[ShipStation] Failed to void label:', message)
    return { approved: false, message: '', error: message }
  }
}

// ============================================================================
// Connection Test — GET /v2/carriers
// ============================================================================

interface ShipStationCarrier {
  carrier_id: string
  carrier_code: string
  friendly_name: string
  account_number: string
  requires_funded_amount: boolean
  balance: number
  nickname: string | null
}

interface ShipStationCarriersResponse {
  carriers: ShipStationCarrier[]
}

/**
 * Test the ShipStation connection by listing configured carriers.
 *
 * GET /v2/carriers
 */
export async function testConnection(): Promise<{
  success: boolean
  carriers?: Array<{ name: string; code: string; carrierId: string }>
  error?: string
}> {
  try {
    if (!isConfigured()) {
      return { success: false, error: 'SHIPSTATION_API_KEY is not set' }
    }

    const response =
      await apiRequest<ShipStationCarriersResponse>('/v2/carriers')

    return {
      success: true,
      carriers: response.carriers.map((c) => ({
        name: c.friendly_name,
        code: c.carrier_code,
        carrierId: c.carrier_id,
      })),
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: message }
  }
}
