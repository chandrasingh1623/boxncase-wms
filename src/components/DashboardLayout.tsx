'use client'

import { useState } from 'react'
import { Sidebar } from './Sidebar'
import { Header } from './Header'

interface DashboardLayoutProps {
  children: React.ReactNode
  userName: string
  userRole: 'ADMIN' | 'EMPLOYEE'
  expirationAlertCount?: number
  tenantSlug: string
}

export function DashboardLayout({ children, userName, userRole, expirationAlertCount = 0, tenantSlug }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="flex h-screen bg-[#F4F6F8]">
      <Sidebar
        userRole={userRole}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        expirationAlertCount={expirationAlertCount}
        tenantSlug={tenantSlug}
      />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          userName={userName}
          onMenuClick={() => setSidebarOpen(true)}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  )
}
