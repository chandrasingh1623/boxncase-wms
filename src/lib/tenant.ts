import { auth } from './auth'

export async function getTenantContext() {
  const session = await auth()
  if (!session?.user?.tenantId) {
    throw new Error('No tenant context')
  }
  return {
    tenantId: session.user.tenantId,
    tenantSlug: session.user.tenantSlug,
    userId: session.user.id,
    userRole: session.user.role,
  }
}
