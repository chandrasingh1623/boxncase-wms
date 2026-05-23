import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { prisma } from './db'
import { authConfig } from './auth.config'

declare module 'next-auth' {
  interface User {
    role: 'ADMIN' | 'EMPLOYEE'
    tenantId: string
    tenantSlug: string
  }
  interface Session {
    user: {
      id: string
      name: string
      email: string
      role: 'ADMIN' | 'EMPLOYEE'
      tenantId: string
      tenantSlug: string
    }
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    id: string
    role: 'ADMIN' | 'EMPLOYEE'
    tenantId: string
    tenantSlug: string
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        const email = credentials.email as string
        const password = credentials.password as string

        const user = await prisma.user.findFirst({
          where: { email },
          include: { tenant: { select: { id: true, slug: true } } },
        })

        if (!user) {
          return null
        }

        const isPasswordValid = await bcrypt.compare(password, user.passwordHash)

        if (!isPasswordValid) {
          return null
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          tenantId: user.tenant.id,
          tenantSlug: user.tenant.slug,
        }
      },
    }),
  ],
})
