'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import {
  Home,
  Package,
  Truck,
  ShoppingCart,
  Send,
  Settings,
  X,
  Clock,
  Archive,
} from 'lucide-react'

interface NavItem {
  name: string
  href: string
  icon: React.ElementType
  adminOnly?: boolean
  badge?: boolean
}

const navItems: NavItem[] = [
  { name: 'Dashboard', href: '/', icon: Home },
  { name: 'Inventory', href: '/inventory', icon: Package },
  { name: 'Receiving', href: '/inventory/receive', icon: Truck },
  { name: 'Expiration Alerts', href: '/inventory/expiration', icon: Clock, badge: true },
  { name: 'Dead Stock', href: '/inventory/no-orders', icon: Archive },
  { name: 'Orders', href: '/orders', icon: ShoppingCart },
  { name: 'Shipments', href: '/shipments', icon: Send },
  { name: 'Settings', href: '/settings', icon: Settings, adminOnly: true },
]

interface SidebarProps {
  userRole: 'ADMIN' | 'EMPLOYEE'
  isOpen: boolean
  onClose: () => void
  expirationAlertCount?: number
  tenantSlug: string
}

export function Sidebar({ userRole, isOpen, onClose, expirationAlertCount = 0, tenantSlug }: SidebarProps) {
  const pathname = usePathname()

  const filteredNavItems = navItems.filter(
    (item) => !item.adminOnly || userRole === 'ADMIN'
  )

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-200 transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:z-auto ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          {/* Logo Section */}
          <div className="flex flex-col items-center px-6 py-6 border-b border-gray-100">
            <div className="flex items-center justify-between w-full mb-4 lg:justify-center">
              <div className="flex flex-col items-center">
                <Image
                  src="/boxncase-logo.png"
                  alt="BoxNCase"
                  width={170}
                  height={85}
                  className="object-contain"
                  priority
                />
                <span className="mt-2 text-xs font-medium tracking-wide text-[#1F2933]">
                  Warehouse Management System
                </span>
              </div>
              <button
                onClick={onClose}
                className="lg:hidden text-gray-400 hover:text-gray-600 absolute right-4 top-4"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
            {filteredNavItems.map((item) => {
              const prefixedHref = item.href === '/'
                ? `/${tenantSlug}`
                : `/${tenantSlug}${item.href}`

              // Check if there's a more specific route that matches
              const hasMoreSpecificMatch = filteredNavItems.some(
                (other) => {
                  const otherPrefixed = other.href === '/'
                    ? `/${tenantSlug}`
                    : `/${tenantSlug}${other.href}`
                  return otherPrefixed !== prefixedHref &&
                    otherPrefixed.startsWith(prefixedHref) &&
                    pathname.startsWith(otherPrefixed)
                }
              )
              const isActive =
                pathname === prefixedHref ||
                (item.href !== '/' && pathname.startsWith(prefixedHref) && !hasMoreSpecificMatch)

              return (
                <Link
                  key={item.name}
                  href={prefixedHref}
                  onClick={onClose}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#3264B7] text-white'
                      : 'text-[#1F2933] hover:bg-gray-100'
                  }`}
                >
                  <item.icon className={`h-5 w-5 flex-shrink-0 ${isActive ? '' : 'text-[#499C70]'}`} />
                  <span className="flex-1">{item.name}</span>
                  {item.badge && expirationAlertCount > 0 && (
                    <span className="ml-auto inline-flex items-center justify-center px-1.5 py-0.5 text-xs font-bold leading-none text-white bg-red-500 rounded-full">
                      {expirationAlertCount}
                    </span>
                  )}
                </Link>
              )
            })}
          </nav>

          {/* Footer - Powered By */}
          <div className="px-6 py-4 border-t border-gray-100">
            <div className="flex items-center justify-center gap-1.5">
              <span className="text-sm text-gray-400">Powered by</span>
              <Image
                src="/powered-by-icon.png"
                alt="Powered by"
                width={18}
                height={18}
                className="object-contain"
              />
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
