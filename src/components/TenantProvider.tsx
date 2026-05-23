'use client'

import { createContext, useContext } from 'react'

interface TenantContextValue {
  slug: string
}

const TenantContext = createContext<TenantContextValue>({ slug: '' })

export function TenantProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <TenantContext.Provider value={{ slug }}>
      {children}
    </TenantContext.Provider>
  )
}

export function useTenant() {
  return useContext(TenantContext)
}

export function useTenantPath(path: string): string {
  const { slug } = useTenant()
  if (path.startsWith('/')) {
    return `/${slug}${path}`
  }
  return `/${slug}/${path}`
}
