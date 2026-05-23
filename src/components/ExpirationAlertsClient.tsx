'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Clock, CalendarClock, XCircle } from 'lucide-react'
import { useTenant } from './TenantProvider'

interface BatchRow {
  id: string
  productId: string
  productName: string
  productSku: string
  lotNumber: string | null
  quantity: number
  expirationDate: string
}

interface ExpirationAlertsClientProps {
  expiredCount: number
  within30Count: number
  within90Count: number
  batches: BatchRow[]
}

type Filter = 'all' | 'expired' | '30days' | '90days'

function getStatus(expirationDate: string) {
  const now = new Date()
  const exp = new Date(expirationDate)
  const diffMs = exp.getTime() - now.getTime()
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays < 0) return { label: 'EXPIRED', className: 'bg-red-100 text-red-800', days: diffDays, category: 'expired' as const }
  if (diffDays <= 7) return { label: 'URGENT', className: 'bg-red-100 text-red-700', days: diffDays, category: '30days' as const }
  if (diffDays <= 30) return { label: 'WARNING', className: 'bg-yellow-100 text-yellow-800', days: diffDays, category: '30days' as const }
  if (diffDays <= 90) return { label: 'UPCOMING', className: 'bg-orange-100 text-orange-800', days: diffDays, category: '90days' as const }
  return { label: 'OK', className: 'bg-green-100 text-green-800', days: diffDays, category: 'ok' as const }
}

export function ExpirationAlertsClient({
  expiredCount,
  within30Count,
  within90Count,
  batches,
}: ExpirationAlertsClientProps) {
  const { slug } = useTenant()
  const [filter, setFilter] = useState<Filter>('all')

  const filteredBatches = batches.filter((b) => {
    if (filter === 'all') return true
    const status = getStatus(b.expirationDate)
    if (filter === 'expired') return status.category === 'expired'
    if (filter === '30days') return status.category === '30days' || status.category === 'expired'
    if (filter === '90days') return status.category === '90days' || status.category === '30days' || status.category === 'expired'
    return true
  })

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'expired', label: 'Expired' },
    { key: '30days', label: 'Within 30 Days' },
    { key: '90days', label: 'Within 90 Days' },
  ]

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Expiration Alerts</h1>
        <p className="mt-1 text-sm text-gray-500">
          Monitor batch expiration dates and take action on expiring inventory
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-xl shadow-sm border border-red-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-lg">
              <XCircle className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Expired</p>
              <p className="text-2xl font-bold text-red-600">{expiredCount}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-yellow-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <AlertTriangle className="h-5 w-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Within 30 Days</p>
              <p className="text-2xl font-bold text-yellow-600">{within30Count}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-orange-200 p-5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-100 rounded-lg">
              <CalendarClock className="h-5 w-5 text-orange-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Within 90 Days</p>
              <p className="text-2xl font-bold text-orange-600">{within90Count}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 mb-4">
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
        {filteredBatches.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Clock className="h-8 w-8 mx-auto mb-2 text-gray-300" />
            <p>No batches match the current filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Product</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">SKU</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Lot #</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Batch Qty</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Expiration</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Days Left</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredBatches.map((batch) => {
                  const status = getStatus(batch.expirationDate)
                  const isExpired = status.category === 'expired'
                  return (
                    <tr key={batch.id} className={isExpired ? 'bg-red-50' : 'hover:bg-gray-50'}>
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">{batch.productName}</td>
                      <td className="px-4 py-3 text-sm text-gray-500 font-mono">{batch.productSku}</td>
                      <td className="px-4 py-3 text-sm text-gray-500">{batch.lotNumber || '—'}</td>
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">{batch.quantity}</td>
                      <td className="px-4 py-3 text-sm text-gray-500">
                        {new Date(batch.expirationDate).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-500">
                        {status.days < 0 ? `${Math.abs(status.days)} days ago` : `${status.days} days`}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex gap-2">
                          <Link
                            href={`/${slug}/inventory/products/${batch.productId}`}
                            className="text-blue-600 hover:text-blue-800"
                          >
                            View
                          </Link>
                          <Link
                            href={`/${slug}/inventory/products/${batch.productId}`}
                            className="text-gray-600 hover:text-gray-800"
                          >
                            Adjust
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
