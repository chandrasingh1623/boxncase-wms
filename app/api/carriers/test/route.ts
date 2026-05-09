import { NextResponse } from 'next/server'
import { auth } from '@/src/lib/auth'
import { prisma } from '@/src/lib/db'
import * as shipstation from '@/src/lib/shipstation'

export async function POST() {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    })

    if (currentUser?.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (!shipstation.isConfigured()) {
      return NextResponse.json(
        { error: 'ShipStation is not configured — set SHIPSTATION_API_KEY' },
        { status: 400 }
      )
    }

    const result = await shipstation.testConnection()

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      carrier: 'ShipStation',
      carriers: result.carriers,
      carrierCount: result.carriers?.length || 0,
    })
  } catch (error) {
    console.error('[Carrier Test] Error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
