import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/src/lib/db'
import { getTenantContext } from '@/src/lib/tenant'
import { AdjustStockForm } from '@/src/components/AdjustStockForm'

interface AdjustStockPageProps {
  params: Promise<{ id: string }>
}

export default async function AdjustStockPage({ params }: AdjustStockPageProps) {
  const { tenantId, userId } = await getTenantContext()
  const { id } = await params

  const product = await prisma.product.findFirst({
    where: { id, tenantId },
    select: {
      id: true,
      sku: true,
      name: true,
      currentStock: true,
    },
  })

  if (!product) {
    notFound()
  }

  return (
    <AdjustStockForm
      product={product}
      userId={userId}
    />
  )
}
