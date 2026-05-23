/**
 * Data migration: Create legacy InventoryBatch records for existing products with stock.
 * Run with: npx tsx prisma/migrate-batches.ts
 */

import { Pool } from 'pg'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../app/generated/prisma/client'

async function main() {
  const connectionString = process.env.DATABASE_URL!
  const pool = new Pool({ connectionString })
  const adapter = new PrismaPg(pool)
  const prisma = new PrismaClient({ adapter })

  const products = await prisma.product.findMany({
    where: { currentStock: { gt: 0 } },
    select: { id: true, name: true, sku: true, currentStock: true },
  })

  console.log(`Found ${products.length} products with stock > 0`)

  for (const product of products) {
    // Check if batches already exist for this product
    const existingBatch = await prisma.inventoryBatch.findFirst({
      where: { productId: product.id },
    })
    if (existingBatch) {
      console.log(`  Skipping ${product.sku} — batch already exists`)
      continue
    }

    // Find the most recent RECEIVED transaction
    let transaction = await prisma.inventoryTransaction.findFirst({
      where: { productId: product.id, type: 'RECEIVED' },
      orderBy: { createdAt: 'desc' },
    })

    // If no RECEIVED transaction, create a synthetic ADJUSTED one
    if (!transaction) {
      // Find any user to attribute the transaction to
      const user = await prisma.user.findFirst()
      if (!user) {
        console.log(`  Skipping ${product.sku} — no users in system`)
        continue
      }

      transaction = await prisma.inventoryTransaction.create({
        data: {
          tenantId: 'default-tenant',
          productId: product.id,
          quantity: product.currentStock,
          type: 'ADJUSTED',
          notes: 'Legacy batch migration — synthetic transaction',
          userId: user.id,
        },
      })
      console.log(`  Created synthetic transaction for ${product.sku}`)
    }

    // Check if this transaction already has a batch linked
    const existingTxBatch = await prisma.inventoryBatch.findUnique({
      where: { transactionId: transaction.id },
    })
    if (existingTxBatch) {
      console.log(`  Skipping ${product.sku} — transaction already has a batch`)
      continue
    }

    await prisma.inventoryBatch.create({
      data: {
        tenantId: 'default-tenant',
        productId: product.id,
        quantity: product.currentStock,
        transactionId: transaction.id,
      },
    })

    console.log(`  Created legacy batch for ${product.sku} (qty: ${product.currentStock})`)
  }

  console.log('Migration complete')
  await prisma.$disconnect()
  pool.end()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
