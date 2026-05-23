import { prisma } from '@/src/lib/db'
import { getTenantContext } from '@/src/lib/tenant'
import { ProductsTable } from '@/src/components/ProductsTable'

const PAGE_SIZE = 50

interface PageProps {
  searchParams: Promise<{
    page?: string
    search?: string
    status?: string
  }>
}

export default async function InventoryPage({ searchParams }: PageProps) {
  const { tenantId } = await getTenantContext()
  const params = await searchParams
  const page = Math.max(1, parseInt(params.page || '1', 10))
  const search = params.search?.trim() || ''
  const status = params.status || 'all'

  // Build WHERE conditions as raw SQL fragments to support column-to-column comparison for "low stock"
  const conditions: string[] = ['"tenantId" = $1']
  const values: unknown[] = [tenantId]
  let paramIndex = 2

  if (search) {
    conditions.push(`("sku" ILIKE $${paramIndex} OR "name" ILIKE $${paramIndex})`)
    values.push(`%${search}%`)
    paramIndex++
  }

  if (status === 'out') {
    conditions.push(`"currentStock" = 0`)
  } else if (status === 'low') {
    conditions.push(`"currentStock" > 0 AND "currentStock" <= "lowStockThreshold"`)
  } else if (status === 'in') {
    conditions.push(`"currentStock" > 0`)
  }

  const whereClause = conditions.join(' AND ')

  const countQuery = `SELECT COUNT(*) as count FROM "Product" WHERE ${whereClause}`
  const dataQuery = `
    SELECT "id", "sku", "name", "currentStock", "lowStockThreshold", CAST("weight" AS TEXT) as weight
    FROM "Product"
    WHERE ${whereClause}
    ORDER BY "name" ASC
    LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
  `

  const limitOffset = [PAGE_SIZE, (page - 1) * PAGE_SIZE]

  const [countResult, products] = await Promise.all([
    prisma.$queryRawUnsafe<[{ count: bigint }]>(countQuery, ...values),
    prisma.$queryRawUnsafe<
      {
        id: string
        sku: string
        name: string
        currentStock: number
        lowStockThreshold: number
        weight: string
      }[]
    >(dataQuery, ...values, ...limitOffset),
  ])

  const totalCount = Number(countResult[0].count)
  const totalPages = Math.ceil(totalCount / PAGE_SIZE)

  return (
    <ProductsTable
      products={products}
      page={page}
      totalPages={totalPages}
      totalCount={totalCount}
      search={search}
      status={status}
    />
  )
}
