import 'server-only'
import { createHash } from 'node:crypto'

export type BuilderShowcaseCategory = 'all' | 'saas' | 'website' | 'booking' | 'store' | '3d'
export type BuilderShowcaseItemCategory = Exclude<BuilderShowcaseCategory, 'all'>

export interface BuilderShowcaseThumbnail {
  desktop: string
  mobile: string
  desktopWidth: number
  desktopHeight: number
  mobileWidth: number
  mobileHeight: number
  alt: string
}

export interface BuilderShowcaseItem {
  id: string
  name: string
  /** Display-only label for the browser-chrome pill. Never use it to build an <a href>. */
  subdomain: string
  /** Display-only alias of subdomain (same value). */
  displayDomain: string
  /**
   * Absolute URL of a real, HTTP-200 verified *.sites.transovo.ai deployment, or null when the
   * curated archetype has no live deployment. FE must only render an external preview link when
   * this is a non-null string (and liveUrlAvailable is true); otherwise use remixHref.
   */
  previewUrl: string | null
  liveUrlAvailable: boolean
  category: BuilderShowcaseItemCategory
  badge: string
  prompt: string
  accent: string
  isSidebarApp: boolean
  metrics?: readonly [string, string, string]
  thumbnail: BuilderShowcaseThumbnail
  remixHref: string
  featured: boolean
}

export interface BuilderShowcaseCategorySummary {
  id: BuilderShowcaseCategory
  label: string
  count: number
}

export interface BuilderShowcaseResponse {
  items: BuilderShowcaseItem[]
  categories: BuilderShowcaseCategorySummary[]
  total: number
  activeCategory: BuilderShowcaseCategory
  version: string
}

const CATALOG_VERSION = '2026-12-20-v2'

export const ALLOWED_SHOWCASE_CATEGORIES: readonly BuilderShowcaseCategory[] = [
  'all',
  'saas',
  'website',
  'booking',
  'store',
  '3d',
] as const

const CATEGORY_LABELS: Record<BuilderShowcaseCategory, string> = {
  all: 'All',
  saas: 'SaaS Apps',
  website: 'Websites',
  booking: 'Booking',
  store: 'Online Stores',
  '3d': '3D',
}

function buildRemixHref(prompt: string, type: BuilderShowcaseItemCategory, src: string): string {
  const params = new URLSearchParams({ prompt, type, src })
  return `/app/agent-lab/builder?${params.toString()}`
}

/**
 * Curated read-only Builder showcase catalog (LND-BLD-010).
 * Never references or touches the coffee-roastery proof site.
 */
const RAW_SHOWCASE_ITEMS: readonly BuilderShowcaseItem[] = [
  {
    id: 'fleetpulse',
    name: 'FleetPulse Logistics SaaS',
    subdomain: 'fleetpulse.sites.transovo.ai',
    displayDomain: 'fleetpulse.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: 'saas',
    badge: 'SaaS App · Left Sidebar',
    prompt: 'Build a SaaS logistics operations dashboard with left sidebar, live shipments table, and KPI cards',
    accent: '#1652f0',
    isSidebarApp: true,
    metrics: ['148 Active', '99.2% On-time', '$84.2k'],
    thumbnail: {
      desktop: '/images/builder-landing/fleetpulse-desktop.webp',
      mobile: '/images/builder-landing/fleetpulse-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'FleetPulse Logistics SaaS dashboard preview with persistent left sidebar',
    },
    remixHref: buildRemixHref(
      'Build a SaaS logistics operations dashboard with left sidebar, live shipments table, and KPI cards',
      'saas',
      'builder-gallery',
    ),
    featured: true,
  },
  {
    id: 'atelier',
    name: 'Atelier Roasters',
    subdomain: 'atelier.sites.transovo.ai',
    displayDomain: 'atelier.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: 'website',
    badge: 'Website',
    prompt: 'Build an editorial specialty coffee roastery website with origin story, menu, and wholesale form',
    accent: '#b45309',
    isSidebarApp: false,
    thumbnail: {
      desktop: '/images/builder-landing/atelier-desktop.webp',
      mobile: '/images/builder-landing/atelier-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'Atelier Roasters editorial website preview',
    },
    remixHref: buildRemixHref(
      'Build an editorial specialty coffee roastery website with origin story, menu, and wholesale form',
      'website',
      'builder-gallery',
    ),
    featured: true,
  },
  {
    id: 'clearline',
    name: 'Clearline Dental Booking',
    subdomain: 'clearline.sites.transovo.ai',
    displayDomain: 'clearline.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: 'booking',
    badge: 'Booking Site',
    prompt: 'Build a modern dental studio website with service grid, provider bios, and online booking',
    accent: '#0284c7',
    isSidebarApp: false,
    thumbnail: {
      desktop: '/images/builder-landing/clearline-desktop.webp',
      mobile: '/images/builder-landing/clearline-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'Clearline Dental Booking site preview with service grid and appointment scheduling',
    },
    remixHref: buildRemixHref(
      'Build a modern dental studio website with service grid, provider bios, and online booking',
      'booking',
      'builder-gallery',
    ),
    featured: true,
  },
  {
    id: 'kova',
    name: 'Kova Audio Store',
    subdomain: 'kova-audio.sites.transovo.ai',
    displayDomain: 'kova-audio.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: 'store',
    badge: 'Online Store',
    prompt: 'Build a minimalist DTC audio storefront with product grid, colorway swatches, and cart drawer',
    accent: '#0f172a',
    isSidebarApp: false,
    thumbnail: {
      desktop: '/images/builder-landing/kova-desktop.webp',
      mobile: '/images/builder-landing/kova-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'Kova Audio minimalist online storefront preview',
    },
    remixHref: buildRemixHref(
      'Build a minimalist DTC audio storefront with product grid, colorway swatches, and cart drawer',
      'store',
      'builder-gallery',
    ),
    featured: true,
  },
  {
    id: 'apex-pipeline',
    name: 'Apex Field Pipeline',
    subdomain: 'apex-ops.sites.transovo.ai',
    displayDomain: 'apex-ops.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: 'saas',
    badge: 'SaaS App · Left Sidebar',
    prompt: 'Build a left-sidebar SaaS revenue pipeline workspace with deal stages and inspection drawer',
    accent: '#2563eb',
    isSidebarApp: true,
    metrics: ['42 Deals', '31% Win', '$412k'],
    thumbnail: {
      desktop: '/images/builder-landing/apex-pipeline-desktop.webp',
      mobile: '/images/builder-landing/apex-pipeline-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'Apex Field Pipeline SaaS workspace preview with left sidebar',
    },
    remixHref: buildRemixHref(
      'Build a left-sidebar SaaS revenue pipeline workspace with deal stages and inspection drawer',
      'saas',
      'builder-gallery',
    ),
    featured: true,
  },
  {
    id: 'solstice-3d',
    name: 'Solstice 3D Studio',
    subdomain: 'solstice3d.sites.transovo.ai',
    displayDomain: 'solstice3d.sites.transovo.ai',
    previewUrl: null,
    liveUrlAvailable: false,
    category: '3d',
    badge: '3D Showcase',
    prompt: 'Build an interactive 3D spatial product showcase landing page with camera presets',
    accent: '#4f46e5',
    isSidebarApp: false,
    thumbnail: {
      desktop: '/images/builder-landing/solstice-3d-desktop.webp',
      mobile: '/images/builder-landing/solstice-3d-mobile.webp',
      desktopWidth: 960,
      desktopHeight: 600,
      mobileWidth: 390,
      mobileHeight: 680,
      alt: 'Solstice 3D Studio interactive spatial showcase preview',
    },
    remixHref: buildRemixHref(
      'Build an interactive 3D spatial product showcase landing page with camera presets',
      '3d',
      'builder-gallery',
    ),
    featured: true,
  },
] as const

export function isValidShowcaseCategory(value: string): value is BuilderShowcaseCategory {
  return (ALLOWED_SHOWCASE_CATEGORIES as readonly string[]).includes(value)
}

export function queryBuilderShowcase(options: {
  category?: BuilderShowcaseCategory
  limit?: number
} = {}): BuilderShowcaseResponse {
  const activeCategory: BuilderShowcaseCategory = options.category ?? 'all'
  const filtered =
    activeCategory === 'all'
      ? [...RAW_SHOWCASE_ITEMS]
      : RAW_SHOWCASE_ITEMS.filter((item) => item.category === activeCategory)

  const capped =
    typeof options.limit === 'number' && Number.isFinite(options.limit)
      ? filtered.slice(0, Math.max(1, Math.min(24, Math.floor(options.limit))))
      : filtered

  const categories: BuilderShowcaseCategorySummary[] = ALLOWED_SHOWCASE_CATEGORIES.map((id) => ({
    id,
    label: CATEGORY_LABELS[id],
    count: id === 'all' ? RAW_SHOWCASE_ITEMS.length : RAW_SHOWCASE_ITEMS.filter((i) => i.category === id).length,
  }))

  return {
    items: capped,
    categories,
    total: filtered.length,
    activeCategory,
    version: CATALOG_VERSION,
  }
}

export interface HomepageBuilderFrame {
  id: string
  mode: 'saas' | 'website'
  title: string
  /** Display-only label for the browser-chrome pill. Never use it to build an <a href>. */
  subdomain: string
  displayDomain: string
  /** Real HTTP-200 verified live preview URL, or null when none exists (see liveUrlAvailable). */
  previewUrl: string | null
  liveUrlAvailable: boolean
  badge: string
  isSidebarApp: boolean
  desktop: { src: string; width: number; height: number; alt: string }
  mobile: { src: string; width: number; height: number; alt: string }
  remixHref: string
}

export interface HomepageImageTile {
  id: string
  slot: 'editorial' | 'transparentPng' | 'signatureStyle'
  title: string
  src: string
  width: number
  height: number
  transparent: boolean
  badge: string
  remixHref: string
}

export interface HomepageShowcaseManifest {
  version: string
  builderFrames: {
    saas: HomepageBuilderFrame
    website: HomepageBuilderFrame
  }
  imagesTiles: HomepageImageTile[]
}

/**
 * Curated static thumbnail manifest for the conglomerate Homepage (HOME-11-014).
 * Zero runtime polling; all assets are static local files under public/images/.
 */
export function getHomepageShowcaseManifest(): HomepageShowcaseManifest {
  const saasItem = RAW_SHOWCASE_ITEMS[0] // FleetPulse Logistics SaaS
  const webItem = RAW_SHOWCASE_ITEMS[1] // Atelier Roasters

  return {
    version: CATALOG_VERSION,
    builderFrames: {
      saas: {
        id: saasItem.id,
        mode: 'saas',
        title: saasItem.name,
        subdomain: saasItem.subdomain,
        displayDomain: saasItem.displayDomain,
        previewUrl: saasItem.previewUrl,
        liveUrlAvailable: saasItem.liveUrlAvailable,
        badge: saasItem.badge,
        isSidebarApp: true,
        desktop: {
          src: saasItem.thumbnail.desktop,
          width: saasItem.thumbnail.desktopWidth,
          height: saasItem.thumbnail.desktopHeight,
          alt: saasItem.thumbnail.alt,
        },
        mobile: {
          src: saasItem.thumbnail.mobile,
          width: saasItem.thumbnail.mobileWidth,
          height: saasItem.thumbnail.mobileHeight,
          alt: `${saasItem.name} mobile preview with mobile-first layout`,
        },
        remixHref: buildRemixHref(saasItem.prompt, 'saas', 'home-builder'),
      },
      website: {
        id: webItem.id,
        mode: 'website',
        title: webItem.name,
        subdomain: webItem.subdomain,
        displayDomain: webItem.displayDomain,
        previewUrl: webItem.previewUrl,
        liveUrlAvailable: webItem.liveUrlAvailable,
        badge: webItem.badge,
        isSidebarApp: false,
        desktop: {
          src: webItem.thumbnail.desktop,
          width: webItem.thumbnail.desktopWidth,
          height: webItem.thumbnail.desktopHeight,
          alt: webItem.thumbnail.alt,
        },
        mobile: {
          src: webItem.thumbnail.mobile,
          width: webItem.thumbnail.mobileWidth,
          height: webItem.thumbnail.mobileHeight,
          alt: `${webItem.name} mobile website preview`,
        },
        remixHref: buildRemixHref(webItem.prompt, 'website', 'home-builder'),
      },
    },
    imagesTiles: [
      {
        id: 'home-editorial',
        slot: 'editorial',
        title: 'Editorial Product Studio',
        src: '/images/showcase/showcase-portrait-3x4.webp',
        width: 768,
        height: 1024,
        transparent: false,
        badge: 'Editorial Studio',
        remixHref:
          '/images?prompt=' +
          encodeURIComponent('Luxury amber glass perfume bottle on travertine stone, warm golden hour studio lighting') +
          '&ratio=3:4&src=home-images',
      },
      {
        id: 'home-transparent-png',
        slot: 'transparentPng',
        title: 'Die-Cut Transparent Sticker',
        src: '/images/studio/style-sticker.png',
        width: 1024,
        height: 1024,
        transparent: true,
        badge: 'Transparent PNG',
        remixHref:
          '/images?prompt=' +
          encodeURIComponent('Cute corgi barista holding an iced latte, die-cut vinyl sticker, clean white border') +
          '&transparent=1&src=home-images',
      },
      {
        id: 'home-signature-style',
        slot: 'signatureStyle',
        title: 'Signature 3D Style',
        src: '/images/showcase/thumb-claymation-toy-figure.webp',
        width: 1024,
        height: 1024,
        transparent: false,
        badge: 'Signature Style',
        remixHref:
          '/images?prompt=' +
          encodeURIComponent('Claymation panda chef plating ramen in a cozy miniature kitchen, soft studio light') +
          '&style=claymation-toy-figure&src=home-images',
      },
    ],
  }
}

export function computeCatalogEtag(payload: unknown): string {
  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)
  return `"pub-${hash}"`
}
