import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/db'

const RESERVED_SLUGS = [
  'admin', 'api', 'login', 'signup', 'sign-in', 'sign-up',
  'dashboard', 'settings', 'support', 'help', 'www', 'app',
  'boxncase', 'static', 'public', '_next',
]

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug')

  if (!slug) {
    return NextResponse.json({ error: 'slug parameter required' }, { status: 400 })
  }

  if (RESERVED_SLUGS.includes(slug)) {
    return NextResponse.json({ available: false, reason: 'reserved' })
  }

  const existing = await prisma.tenant.findUnique({ where: { slug } })

  return NextResponse.json({ available: !existing })
}
