import { Suspense } from 'react'
import Image from 'next/image'
import { LoginForm } from '@/src/components/auth/LoginForm'

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="w-full max-w-md p-8 bg-white rounded-lg shadow-md">
        <div className="flex flex-col items-center mb-8">
          <Image
            src="/boxncase-logo.png"
            alt="BoxNCase"
            width={200}
            height={100}
            className="object-contain"
            priority
          />
          <p className="mt-3 text-sm font-medium tracking-wide text-gray-500">
            Warehouse Management System
          </p>
        </div>
        <Suspense fallback={<LoginFormSkeleton />}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  )
}

function LoginFormSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-4 w-16 bg-gray-200 rounded mb-2" />
        <div className="h-14 bg-gray-200 rounded-lg" />
      </div>
      <div>
        <div className="h-4 w-20 bg-gray-200 rounded mb-2" />
        <div className="h-14 bg-gray-200 rounded-lg" />
      </div>
      <div className="h-14 bg-gray-200 rounded-lg" />
    </div>
  )
}
