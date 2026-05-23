import { prisma } from '@/src/lib/db'
import { getTenantContext } from '@/src/lib/tenant'
import { DeadStockClient } from '@/src/components/DeadStockClient'

interface DeadStockRow {
  id: string
  name: string
  sku: string
  currentStock: number
  stockValue: number
  lastOrderedDate: string | null
  daysSinceLastOrder: number | null
}

export default async function DeadStockPage() {
  const { tenantId } = await getTenantContext()

  // Raw SQL: LEFT JOIN Product → OrderItem → Order to get last order date and avg price
  const results: {
    id: string
    name: string
    sku: string
    current_stock: number
    avg_price: number | null
    last_ordered: Date | null
  }[] = await prisma.$queryRaw`
    SELECT
      p.id,
      p.name,
      p.sku,
      p."currentStock" as current_stock,
      AVG(oi.price)::float as avg_price,
      MAX(o."createdAt") as last_ordered
    FROM "Product" p
    LEFT JOIN "OrderItem" oi ON oi."productId" = p.id
    LEFT JOIN "Order" o ON o.id = oi."orderId"
    WHERE p."currentStock" > 0 AND p."tenantId" = ${tenantId}
    GROUP BY p.id, p.name, p.sku, p."currentStock"
    ORDER BY p."currentStock" DESC
  `

  const now = new Date()
  const products: DeadStockRow[] = results.map((r) => {
    const lastOrderedDate = r.last_ordered ? new Date(r.last_ordered).toISOString() : null
    const daysSinceLastOrder = r.last_ordered
      ? Math.floor((now.getTime() - new Date(r.last_ordered).getTime()) / (1000 * 60 * 60 * 24))
      : null
    const avgPrice = r.avg_price ?? 0
    return {
      id: r.id,
      name: r.name,
      sku: r.sku,
      currentStock: r.current_stock,
      stockValue: Math.round(avgPrice * r.current_stock * 100) / 100,
      lastOrderedDate,
      daysSinceLastOrder,
    }
  })

  return <DeadStockClient products={products} />
}
