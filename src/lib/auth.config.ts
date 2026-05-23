import type { NextAuthConfig } from 'next-auth'

export const authConfig: NextAuthConfig = {
  pages: {
    signIn: '/login',
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user
      const isOnLogin = nextUrl.pathname.startsWith('/login')
      const isAuthApi = nextUrl.pathname.startsWith('/api/auth')
      const isWebhook = nextUrl.pathname.startsWith('/api/webhooks')
      const isPublicApi = nextUrl.pathname.startsWith('/api/shopify/register-webhooks')

      // Allow public routes
      if (isAuthApi || isWebhook || isPublicApi) {
        return true
      }

      if (isOnLogin) {
        if (isLoggedIn) {
          const slug = (auth?.user as { tenantSlug?: string })?.tenantSlug || 'boxncase'
          return Response.redirect(new URL(`/${slug}`, nextUrl))
        }
        return true
      }

      return isLoggedIn
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string
        token.role = user.role
        token.tenantId = user.tenantId
        token.tenantSlug = user.tenantSlug
      }
      return token
    },
    async session({ session, token }) {
      session.user.id = token.id as string
      session.user.role = token.role as 'ADMIN' | 'EMPLOYEE'
      session.user.tenantId = token.tenantId as string
      session.user.tenantSlug = token.tenantSlug as string
      return session
    },
  },
  providers: [],
  session: {
    strategy: 'jwt',
  },
}
