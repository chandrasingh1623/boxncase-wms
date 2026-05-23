'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Archive, Package, DollarSign } from 'lucide-react'
import { useTenant } from './TenantProvider'

interface DeadStockRow {
  id: string
  name: string
  sku: string
  currentStock: number
  stockValue: number
  lastOrderedDate: string | null
  daysSinceLastOrder: number | null
}

interface DeadStockClientProps {
  products: DeadStockRow[]
}

type Filter = 'never' | '30days' | '60days' | '90days'

export function DeadStockClient({ products }: DeadStockClientProps) {
  const { slug } = useTenant()
  const [filter, setFilter] = useState<Filter>('never')

  const filteredProducts = products.filter((p) => {
    if (filter === 'never') return p.lastOrderedDate === null
    const days = parseInt(filter)
    if (p.daysSinceLastOrder === null) return true // never ordered
    return p.daysSinceLastOrder >= days
  })

  const totalItems = filteredProducts.length
  const totalUnits = filteredProducts.reduce((sum, p) => sum + p.currentStock, 0)
  const totalValue = filteredProducts.reduce((sum, p) => sum + p.stockValue, 0)

  const tabs: { key: Filter; label: string }[] = [
    { key: 'never', label: 'No Orders Ever' },
    { key: '30days', label: 'No Orders in 30 Days' },
    { key: '60days', label: 'No Orders in 60 Days' },
    { key: '90days', label: 'No Orders in 90 Days' },
  ]

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Dead Stock</h1>
        <p className="mt-1 text-sm text-gray-500">
          Products with inventory but no recent orders
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gray-100 rounded-lg">
              <Archive className="h-5 w-5 text-gray-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Total Items</p>
              <p className="text-2xl font-bold text-gray-900">{totalItems}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Package className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Total Units</p>
              <p className="text-2xl font-bold text-gray-900">{totalUnits.toLocaleString()}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <DollarSign className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Total Value</p>
              <p className="text-2xl font-bold text-gray-900">
                ${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              filter === tab.key
                ? 'bg-[#3264B7] text-white'
                : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Archive className="h-8 w-8 mx-auto mb-2 text-gray-300" />
            <p>No dead stock found for this filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Product</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">SKU</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Current Stock</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Stock Value</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Last Ordered</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Days Since Order</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{product.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-500 font-mono">{product.sku}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{product.currentStock}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      ${product.stockValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {product.lastOrderedDate
                        ? new Date(product.lastOrderedDate).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Never'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {product.daysSinceLastOrder !== null ? `${product.daysSinceLastOrder} days` : '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex gap-2">
                        <Link
                          href={`/${slug}/inventory/products/${product.id}`}
                          className="text-blue-600 hover:text-blue-800"
                        >
                          View
                        </Link>
                        <Link
                          href={`/${slug}/inventory/products/${product.id}`}
                          className="text-gray-600 hover:text-gray-800"
                        >
                          Adjust
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
