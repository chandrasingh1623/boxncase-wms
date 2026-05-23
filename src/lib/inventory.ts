import type { PrismaClient } from '@/app/generated/prisma/client'

type TransactionClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

/**
 * Deplete inventory batches using FEFO (First Expired, First Out).
 * Batches with the soonest expiration date are depleted first.
 * Batches with no expiration date are depleted last.
 * Batches that reach 0 quantity are deleted.
 */
export async function depleteBatchesFEFO(
  tx: TransactionClient,
  productId: string,
  quantity: number
) {
  const batches = await tx.inventoryBatch.findMany({
    where: { productId, quantity: { gt: 0 } },
    orderBy: [
      { expirationDate: { sort: 'asc', nulls: 'last' } },
      { receivedAt: 'asc' },
    ],
  })

  let remaining = quantity

  for (const batch of batches) {
    if (remaining <= 0) break

    const deduct = Math.min(batch.quantity, remaining)
    const newQty = batch.quantity - deduct

    if (newQty === 0) {
      await tx.inventoryBatch.delete({ where: { id: batch.id } })
    } else {
      await tx.inventoryBatch.update({
        where: { id: batch.id },
        data: { quantity: newQty },
      })
    }

    remaining -= deduct
  }
}
