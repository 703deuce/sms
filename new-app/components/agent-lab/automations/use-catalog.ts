'use client'

import { useEffect, useState } from 'react'
import { auto } from './api'
import type { Catalog } from './types'

let cached: Catalog | null = null
let inflight: Promise<Catalog> | null = null

/** The step, trigger and example catalog changes only on deploys: fetch once per page load. */
export function useCatalog(): Catalog | null {
  const [cat, setCat] = useState<Catalog | null>(cached)
  useEffect(() => {
    if (cached) return
    inflight ??= auto<Catalog>('catalog').then((c) => (cached = c))
    let live = true
    void inflight.then((c) => live && setCat(c)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return cat
}
