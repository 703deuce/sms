import Link from 'next/link'
import { ImageOff } from 'lucide-react'

export default function SharedImageNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-20 text-center" data-testid="shared-image-not-found">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <ImageOff className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-xl font-semibold text-slate-900">This shared image isn&apos;t available</h1>
      <p className="mt-2 text-sm text-slate-600">
        The link may be incomplete or the image may have been removed. You can still create your own for free.
      </p>
      <Link
        href="/images"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
      >
        Create free in Images Studio
      </Link>
    </main>
  )
}
