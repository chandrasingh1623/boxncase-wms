import NextAuth from 'next-auth'
import { authConfig } from '@/src/lib/auth.config'
import { NextResponse } from 'next/server'

const { auth } = NextAuth(authConfig)

// Known non-tenant path prefixes
const NON_SLUG_PREFIXES = ['_next', 'api', 'login', 'sign-in', 'sign-up', 'signup', 'admin']

function isSlugPath(pathname: string): boolean {
  const firstSegment = pathname.split('/').filter(Boolean)[0]
  if (!firstSegment) return false
  if (NON_SLUG_PREFIXES.includes(firstSegment)) return false
  if (firstSegment.includes('.')) return false // static files like favicon.ico
  return true
}

export default auth((req) => {
  const { pathname } = req.nextUrl

  // If path starts with a tenant slug, rewrite to the (dashboard) route group
  if (isSlugPath(pathname)) {
    const segments = pathname.split('/').filter(Boolean)
    const slug = segments[0]
    const remainingPath = '/' + segments.slice(1).join('/')

    const url = req.nextUrl.clone()
    url.pathname = remainingPath === '/' ? '/' : remainingPath

    const response = NextResponse.rewrite(url)
    response.headers.set('x-tenant-slug', slug)
    return response
  }

  // Redirect authenticated users from root to their tenant dashboard
  if (pathname === '/') {
    const session = req.auth
    if (session?.user) {
      const slug = (session.user as { tenantSlug?: string }).tenantSlug || 'boxncase'
      return NextResponse.redirect(new URL(`/${slug}`, req.nextUrl))
    }
  }

  return NextResponse.next()
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$).*)'],
}
