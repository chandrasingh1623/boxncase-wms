/**
 * USPS API Service (v3)
 *
 * Uses OAuth 2.0 client_credentials flow for authentication.
 * API Base: https://api.usps.com
 *
 * Required environment variables:
 *   - USPS_CLIENT_ID
 *   - USPS_CLIENT_SECRET
 *
 * Optional (needed for label creation only):
 *   - USPS_CRID
 *   - USPS_MID
 *   - USPS_MANIFEST_MID
 *   - USPS_ACCOUNT_TYPE (e.g., "EPS")
 *   - USPS_ACCOUNT_NUMBER
 */

const USPS_BASE_URL = 'https://api.usps.com'
const USPS_OAUTH_URL = `${USPS_BASE_URL}/oauth2/v3/token`

// In-memory token cache
let cachedToken: {
  accessToken: string
  expiresAt: number
} | null = null

// Payment authorization token cache (for label creation)
let cachedPaymentToken: {
  token: string
  expiresAt: number
} | null = null

interface USPSConfig {
  clientId: string
  clientSecret: string
}

function getConfig(): USPSConfig | null {
  const clientId = process.env.USPS_CLIENT_ID
  const clientSecret = process.env.USPS_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    console.warn(
      '[USPS] Missing credentials. Set USPS_CLIENT_ID and USPS_CLIENT_SECRET in environment.'
    )
    return null
  }

  return { clientId, clientSecret }
}

/**
 * Check if USPS integration is configured
 */
export function isConfigured(): boolean {
  return getConfig() !== null
}

/**
 * Fetch a new OAuth access token from USPS
 */
async function fetchAccessToken(config: USPSConfig): Promise<string> {
  const response = await fetch(USPS_OAUTH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'client_credentials',
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('[USPS] OAuth token request failed:', response.status, errorText)
    throw new Error(`USPS OAuth failed: ${response.status} ${response.statusText}`)
  }

  const data = await response.json()

  const expiresIn = data.expires_in || 3600
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (expiresIn - 60) * 1000,
  }

  console.log(`[USPS] OAuth token obtained, expires in ${expiresIn} seconds`)
  return data.access_token
}

/**
 * Get a valid access token, refreshing if expired
 */
async function getAccessToken(): Promise<string> {
  const config = getConfig()
  if (!config) {
    throw new Error('USPS is not configured')
  }

  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.accessToken
  }

  return fetchAccessToken(config)
}

/**
 * Make an authenticated API request to USPS
 */
async function uspsRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const accessToken = await getAccessToken()

  const url = endpoint.startsWith('http') ? endpoint : `${USPS_BASE_URL}${endpoint}`

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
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
    console.error(`[USPS] API Error ${response.status}:`, errorBody)
    throw new USPSError(
      `USPS API error: ${response.status} ${response.statusText}`,
      response.status,
      errorBody
    )
  }

  return response.json()
}

export class USPSError extends Error {
  status: number
  details?: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'USPSError'
    this.status = status
    this.details = details
  }
}

// USPS Mail Class codes
export const USPS_SERVICES: Record<string, string> = {
  PRIORITY_MAIL_EXPRESS: 'USPS Priority Mail Express',
  PRIORITY_MAIL: 'USPS Priority Mail',
  USPS_GROUND_ADVANTAGE: 'USPS Ground Advantage',
  FIRST_CLASS_MAIL: 'USPS First Class Mail',
  PARCEL_SELECT: 'USPS Parcel Select Ground',
  MEDIA_MAIL: 'USPS Media Mail',
}

// ============================================================================
// Rate API
// ============================================================================

export interface RateResult {
  serviceCode: string
  serviceName: string
  totalCharge: number
  currency: string
  deliveryDays?: number
}

export interface GetRatesResponse {
  rates: RateResult[]
  error?: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface USPSTotalRatesResponse { totalBasePrice: number; rates: any[]; [key: string]: any }

function estimateUSPSTransitDays(mailClass: string): number {
  const estimates: Record<string, number> = {
    PRIORITY_MAIL_EXPRESS: 1,
    PRIORITY_MAIL: 3,
    FIRST_CLASS_MAIL: 3,
    USPS_GROUND_ADVANTAGE: 5,
    PARCEL_SELECT: 7,
    MEDIA_MAIL: 8,
  }
  return estimates[mailClass] || 5
}

/**
 * Get shipping rates from USPS
 *
 * USPS v3 requires a separate call per mail class, so we call all in parallel.
 */
export async function getRates(params: {
  shipTo: {
    city: string
    state: string
    postalCode: string
    countryCode: string
  }
  packages: Array<{
    weight: number // lbs
    length?: number // inches
    width?: number // inches
    height?: number // inches
  }>
}): Promise<GetRatesResponse> {
  const config = getConfig()
  if (!config) {
    return { rates: [], error: 'USPS is not configured' }
  }

  const warehouseZip = process.env.WAREHOUSE_ZIP || ''
  if (!warehouseZip) {
    return { rates: [], error: 'Warehouse ZIP not configured in environment' }
  }

  try {
    const pkg = params.packages[0]
    const weight = Math.max(0.1, pkg.weight)
    const mailClasses = Object.keys(USPS_SERVICES)

    // Call rates for each mail class in parallel
    const results = await Promise.allSettled(
      mailClasses.map(async (mailClass) => {
        const body = {
          originZIPCode: warehouseZip,
          destinationZIPCode: params.shipTo.postalCode,
          weight,
          length: pkg.length ? Math.max(1, Math.round(pkg.length)) : 12,
          width: pkg.width ? Math.max(1, Math.round(pkg.width)) : 10,
          height: pkg.height ? Math.max(1, Math.round(pkg.height)) : 6,
          mailClass,
          priceType: 'RETAIL',
          mailingDate: new Date().toISOString().split('T')[0],
        }
        const response = await uspsRequest<USPSTotalRatesResponse>(
          '/prices/v3/total-rates/search',
          { method: 'POST', body: JSON.stringify(body) }
        )
        return { mailClass, response }
      })
    )

    const rates: RateResult[] = []
    for (const result of results) {
      if (result.status === 'fulfilled') {
        const { mailClass, response } = result.value
        const price = response.totalBasePrice || response.rates?.[0]?.price || 0
        if (price > 0) {
          rates.push({
            serviceCode: mailClass,
            serviceName: USPS_SERVICES[mailClass] || mailClass,
            totalCharge: price,
            currency: 'USD',
            deliveryDays: estimateUSPSTransitDays(mailClass),
          })
        }
      }
      // Silently skip failed individual service lookups (e.g., First Class weight limit)
    }

    console.log(`[USPS] Got ${rates.length} rates`)
    return { rates: rates.sort((a, b) => a.totalCharge - b.totalCharge) }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown USPS error'
    console.error('[USPS] Failed to get rates:', message)
    return { rates: [], error: `USPS error: ${message}` }
  }
}

// ============================================================================
// Shipping Label API
// ============================================================================

export interface CreateShipmentResult {
  trackingNumber: string
  labelBase64: string
  labelFormat: 'PDF' | 'PNG'
  cost: number
  currency: string
}

export interface CreateShipmentResponse {
  shipment?: CreateShipmentResult
  error?: string
}

/**
 * Get a payment authorization token (required for label creation)
 */
async function getPaymentToken(): Promise<string> {
  if (cachedPaymentToken && Date.now() < cachedPaymentToken.expiresAt) {
    return cachedPaymentToken.token
  }

  const crid = process.env.USPS_CRID
  const mid = process.env.USPS_MID
  const manifestMid = process.env.USPS_MANIFEST_MID
  const accountType = process.env.USPS_ACCOUNT_TYPE || 'EPS'
  const accountNumber = process.env.USPS_ACCOUNT_NUMBER

  if (!crid || !mid || !manifestMid || !accountNumber) {
    throw new Error('USPS payment credentials not configured (USPS_CRID, USPS_MID, USPS_MANIFEST_MID, USPS_ACCOUNT_NUMBER)')
  }

  const response = await uspsRequest<{ paymentToken: string }>('/payments/v3/payment-authorization', {
    method: 'POST',
    body: JSON.stringify({
      roles: [
        {
          roleName: 'PAYER',
          CRID: crid,
          MID: mid,
          manifestMID: manifestMid,
          accountType,
          accountNumber,
        },
        {
          roleName: 'LABEL_OWNER',
          CRID: crid,
          MID: mid,
          manifestMID: manifestMid,
          accountType,
          accountNumber,
        },
      ],
    }),
  })

  // Cache for 8 hours
  cachedPaymentToken = {
    token: response.paymentToken,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  }

  console.log('[USPS] Payment authorization token obtained')
  return response.paymentToken
}

/**
 * Create a shipment and generate a shipping label
 */
export async function createShipment(params: {
  serviceCode: string
  shipTo: {
    name: string
    addressLine1: string
    addressLine2?: string
    city: string
    state: string
    postalCode: string
    countryCode: string
    phone?: string
  }
  packages: Array<{
    weight: number
    length?: number
    width?: number
    height?: number
    description?: string
  }>
  labelFormat?: 'PDF' | 'PNG'
}): Promise<CreateShipmentResponse> {
  const config = getConfig()
  if (!config) {
    return { error: 'USPS is not configured' }
  }

  try {
    const paymentToken = await getPaymentToken()
    const pkg = params.packages[0]
    const nameParts = params.shipTo.name.split(' ')
    const firstName = nameParts[0] || ''
    const lastName = nameParts.slice(1).join(' ') || ''

    const labelBody = {
      imageInfo: {
        imageType: params.labelFormat || 'PDF',
      },
      toAddress: {
        firstName,
        lastName,
        streetAddress: params.shipTo.addressLine1,
        secondaryAddress: params.shipTo.addressLine2 || undefined,
        city: params.shipTo.city,
        state: params.shipTo.state,
        ZIPCode: params.shipTo.postalCode,
      },
      fromAddress: {
        firstName: process.env.WAREHOUSE_NAME || 'BoxNCase',
        lastName: 'Warehouse',
        streetAddress: process.env.WAREHOUSE_ADDRESS1 || '',
        city: process.env.WAREHOUSE_CITY || '',
        state: process.env.WAREHOUSE_STATE || '',
        ZIPCode: process.env.WAREHOUSE_ZIP || '',
      },
      packageDescription: {
        mailClass: params.serviceCode,
        rateIndicator: 'SP',
        weightUOM: 'lb',
        weight: Math.max(0.1, pkg.weight),
        dimensionsUOM: 'in',
        length: pkg.length ? Math.max(1, Math.round(pkg.length)) : 12,
        height: pkg.height ? Math.max(1, Math.round(pkg.height)) : 6,
        width: pkg.width ? Math.max(1, Math.round(pkg.width)) : 10,
        processingCategory: 'MACHINABLE',
        destinationEntryFacilityType: 'NONE',
        mailingDate: new Date().toISOString().split('T')[0],
      },
    }

    const accessToken = await getAccessToken()
    const response = await fetch(`${USPS_BASE_URL}/labels/v3/label`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'X-Payment-Authorization-Token': paymentToken,
      },
      body: JSON.stringify(labelBody),
    })

    if (!response.ok) {
      let errorBody: unknown
      try {
        errorBody = await response.json()
      } catch {
        errorBody = await response.text()
      }
      console.error('[USPS] Label creation failed:', response.status, errorBody)
      throw new USPSError(
        `USPS label error: ${response.status} ${response.statusText}`,
        response.status,
        errorBody
      )
    }

    const data = await response.json()

    console.log(`[USPS] Shipment created: ${data.trackingNumber}`)

    return {
      shipment: {
        trackingNumber: data.trackingNumber,
        labelBase64: data.labelImage,
        labelFormat: (params.labelFormat || 'PDF') as 'PDF' | 'PNG',
        cost: data.postage?.totalPrice || 0,
        currency: 'USD',
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown USPS error'
    console.error('[USPS] Failed to create shipment:', message)
    return { error: `USPS error: ${message}` }
  }
}

/**
 * Test the USPS connection by requesting an OAuth token
 */
export async function testConnection(): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const config = getConfig()
    if (!config) {
      return { success: false, error: 'USPS credentials not configured' }
    }

    await getAccessToken()
    return { success: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return { success: false, error: message }
  }
}
