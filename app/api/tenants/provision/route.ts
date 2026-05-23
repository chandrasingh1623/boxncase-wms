import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'
import { auth } from '@/src/lib/auth'
import bcrypt from 'bcryptjs'

const RESERVED_SLUGS = [
  'admin', 'api', 'login', 'signup', 'sign-in', 'sign-up',
  'dashboard', 'settings', 'support', 'help', 'www', 'app',
  'boxncase', 'static', 'public', '_next',
]

export async function POST(request: NextRequest) {
  try {
    // Require authenticated admin
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { tenantName, tenantSlug, adminName, adminEmail, adminPassword } = body

    if (!tenantName || !tenantSlug || !adminEmail || !adminPassword) {
      return NextResponse.json(
        { error: 'tenantName, tenantSlug, adminEmail, and adminPassword are required' },
        { status: 400 }
      )
    }

    // Validate slug format
    const slugRegex = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/
    if (!slugRegex.test(tenantSlug)) {
      return NextResponse.json(
        { error: 'Slug must be 3-60 characters, lowercase, alphanumeric and hyphens only, cannot start/end with hyphen' },
        { status: 400 }
      )
    }

    // Check reserved slugs
    if (RESERVED_SLUGS.includes(tenantSlug)) {
      return NextResponse.json({ error: 'This name is reserved' }, { status: 400 })
    }

    // Check availability
    const existing = await prisma.tenant.findUnique({ where: { slug: tenantSlug } })
    if (existing) {
      return NextResponse.json({ error: 'This slug is already taken' }, { status: 409 })
    }

    const hashedPassword = await bcrypt.hash(adminPassword, 10)

    // Create tenant + admin user in a transaction
    const tenant = await prisma.$transaction(async (tx) => {
      const t = await tx.tenant.create({
        data: {
          slug: tenantSlug,
          name: tenantName,
          plan: 'free',
          settings: {},
        },
      })

      await tx.user.create({
        data: {
          tenantId: t.id,
          name: adminName || adminEmail,
          email: adminEmail,
          passwordHash: hashedPassword,
          role: 'ADMIN',
        },
      })

      return t
    })

    return NextResponse.json({
      success: true,
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
      },
    })
  } catch (error) {
    console.error('[Tenant Provision] Error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
