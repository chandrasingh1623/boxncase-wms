import { redirect } from 'next/navigation'
import { auth } from '@/src/lib/auth'
import { prisma } from '@/src/lib/db'
import { DashboardLayout } from '@/src/components/DashboardLayout'
import { TenantProvider } from '@/src/components/TenantProvider'

export default async function Layout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()

  if (!session?.user) {
    redirect('/login')
  }

  // Guard: if session lacks tenantId (stale JWT), force re-login
  if (!session.user.tenantId) {
    redirect('/login')
  }

  const tenantId = session.user.tenantId
  const tenantSlug = session.user.tenantSlug

  let expirationAlertCount = 0
  try {
    const in7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    expirationAlertCount = await prisma.inventoryBatch.count({
      where: {
        tenantId,
        expirationDate: { lt: in7Days },
        quantity: { gt: 0 },
      },
    })
  } catch {
    // Table may not exist yet if migration hasn't run
  }

  return (
    <TenantProvider slug={tenantSlug}>
      <DashboardLayout
        userName={session.user.name || 'User'}
        userRole={session.user.role}
        expirationAlertCount={expirationAlertCount}
        tenantSlug={tenantSlug}
      >
        {children}
      </DashboardLayout>
    </TenantProvider>
  )
}
