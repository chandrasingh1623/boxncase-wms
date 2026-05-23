import { prisma } from '@/src/lib/db'
import { getTenantContext } from '@/src/lib/tenant'
import { ExpirationAlertsClient } from '@/src/components/ExpirationAlertsClient'

export default async function ExpirationAlertsPage() {
  const { tenantId } = await getTenantContext()

  const now = new Date()
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  const in90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)

  const [expiredCount, within30Count, within90Count, batches] = await Promise.all([
    prisma.inventoryBatch.count({
      where: {
        tenantId,
        expirationDate: { lt: now },
        quantity: { gt: 0 },
      },
    }),
    prisma.inventoryBatch.count({
      where: {
        tenantId,
        expirationDate: { gte: now, lte: in30Days },
        quantity: { gt: 0 },
      },
    }),
    prisma.inventoryBatch.count({
      where: {
        tenantId,
        expirationDate: { gt: in30Days, lte: in90Days },
        quantity: { gt: 0 },
      },
    }),
    prisma.inventoryBatch.findMany({
      where: {
        tenantId,
        expirationDate: { not: null },
        quantity: { gt: 0 },
      },
      orderBy: { expirationDate: 'asc' },
      include: {
        product: {
          select: { id: true, name: true, sku: true },
        },
      },
    }),
  ])

  const serializedBatches = batches.map((b) => ({
    id: b.id,
    productId: b.product.id,
    productName: b.product.name,
    productSku: b.product.sku,
    lotNumber: b.lotNumber,
    quantity: b.quantity,
    expirationDate: b.expirationDate!.toISOString(),
  }))

  return (
    <ExpirationAlertsClient
      expiredCount={expiredCount}
      within30Count={within30Count}
      within90Count={within90Count}
      batches={serializedBatches}
    />
  )
}
