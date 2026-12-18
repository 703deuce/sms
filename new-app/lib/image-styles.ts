export type ImageStyleTab = 'featured' | 'logos' | 'photo' | 'illustration'

export type AspectRatioId = '1:1' | '16:9' | '9:16' | '4:3' | '3:4'

export interface AspectRatioSpec {
  id: AspectRatioId
  label: string
  width: number
  height: number
  hint: string
}

export const ASPECT_RATIOS: AspectRatioSpec[] = [
  { id: '1:1', label: '1:1', width: 1024, height: 1024, hint: 'Square' },
  { id: '16:9', label: '16:9', width: 1280, height: 720, hint: 'Wide' },
  { id: '9:16', label: '9:16', width: 720, height: 1280, hint: 'Story' },
  { id: '4:3', label: '4:3', width: 1152, height: 864, hint: 'Landscape' },
  { id: '3:4', label: '3:4', width: 864, height: 1152, hint: 'Portrait' },
]

export interface ImageStylePreset {
  id: string
  name: string
  shortDesc: string
  category: Exclude<ImageStyleTab, 'featured'>
  featured?: boolean
  autoTransparent?: boolean
  thumbnail: string
  promptPrefix: string
  promptSuffix: string
  samplePrompt: string
  badge?: string
  /** Optional trained LoRA adapter ID (plugs straight in from COS-154) */
  lora?: string
}

export const STYLE_TABS: { id: ImageStyleTab; label: string; pill?: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'logos', label: 'Logos & Brand', pill: 'PNG' },
  { id: 'photo', label: 'Photo & Cinema' },
  { id: 'illustration', label: 'Illustration & 3D' },
]

export const IMAGE_STYLES: ImageStylePreset[] = [
  // ── Logos & Brand (5 styles, all autoTransparent: true) ────────────────
  {
    id: 'minimalist-vector-logo',
    name: 'Minimalist Vector Logo',
    shortDesc: 'Crisp geometric brand mark',
    category: 'logos',
    featured: true,
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/style-logo-vector.png',
    promptPrefix: 'Minimalist geometric vector logo mark of ',
    promptSuffix:
      ', crisp balanced curves, bold modern SaaS brand emblem, clean negative space, sharp edges, isolated cutout on a transparent background',
    samplePrompt: 'Minimalist geometric falcon emblem for Apex Cloud, cobalt blue and deep navy',
  },
  {
    id: 'app-icon-glass',
    name: 'App Icon / Glass Squircle',
    shortDesc: 'Frosted 3D iOS-grade icon',
    category: 'logos',
    featured: true,
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/showcase-glass-icon.png',
    promptPrefix: 'Sleek frosted glass 3D app icon squircle featuring ',
    promptSuffix:
      ', soft specular reflections, translucent acrylic layers, Apple design craft, centered isolated icon on a transparent background',
    samplePrompt: 'Frosted sapphire glass lightning bolt app icon with subtle glowing rim',
  },
  {
    id: 'luxury-wordmark',
    name: 'Luxury Wordmark',
    shortDesc: 'Editorial typography & monogram',
    category: 'logos',
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/showcase-poster.webp',
    promptPrefix: 'Luxury editorial brand wordmark and monogram logo for ',
    promptSuffix:
      ', refined high-contrast serif lettering, balanced kerning, timeless prestige identity, crisp isolated design on a transparent background',
    samplePrompt: 'ATELIER VERA luxury fashion monogram in brushed obsidian and warm gold',
  },
  {
    id: 'mascot-emblem',
    name: 'Mascot Emblem',
    shortDesc: 'Bold character brand badge',
    category: 'logos',
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/style-3d-toy.webp',
    promptPrefix: 'Clean modern vector mascot emblem logo of ',
    promptSuffix:
      ', confident bold outlines, cohesive two-tone palette, memorable esports and creator brand badge, isolated cutout on a transparent background',
    samplePrompt: 'Friendly cobalt-blue fox mascot emblem wearing minimal headphones',
  },
  {
    id: 'die-cut-sticker',
    name: 'Die-Cut Sticker',
    shortDesc: 'Glossy vinyl cutout with border',
    category: 'logos',
    featured: true,
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/style-sticker.png',
    promptPrefix: 'Cute glossy die-cut vinyl sticker of ',
    promptSuffix:
      ', thick crisp white sticker border, vibrant clean vector illustration, playful charm, isolated cutout on a transparent background',
    samplePrompt: 'Tiny astronaut cat holding a glowing golden star, glossy die-cut sticker',
  },

  // ── Photo & Cinema (7 styles) ──────────────────────────────────────────
  {
    id: 'editorial-product',
    name: 'Editorial Product Studio',
    shortDesc: 'Campaign-grade commercial lighting',
    category: 'photo',
    featured: true,
    thumbnail: '/images/studio/showcase-product-1.webp',
    promptPrefix: 'Commercial editorial product photography of ',
    promptSuffix:
      ', sculptural studio lighting, subtle architectural shadows, ultra-clean surface reflections, luxury campaign quality, shot on medium format camera',
    samplePrompt: 'Minimalist matte ceramic espresso machine on travertine stone plinth in morning light',
  },
  {
    id: 'golden-hour-portrait',
    name: 'Golden Hour Portrait',
    shortDesc: 'Warm natural 85mm editorial',
    category: 'photo',
    featured: true,
    thumbnail: '/images/studio/style-portrait.webp',
    promptPrefix: 'Editorial golden hour portrait photography of ',
    promptSuffix:
      ', natural skin texture, warm sunlit window shadows, shallow depth of field, authentic candid presence, shot on 85mm f/1.8 lens',
    samplePrompt: 'Confident creative director in a sunlit minimalist loft, warm afternoon light',
  },
  {
    id: 'architectural-digest',
    name: 'Architectural Digest',
    shortDesc: 'Sunlit modern spaces & interiors',
    category: 'photo',
    featured: true,
    thumbnail: '/images/studio/style-arch.webp',
    promptPrefix: 'Architectural Digest interior photography of ',
    promptSuffix:
      ', warm natural daylight, honest materials, travertine and oak, balanced rectilinear composition, serene magazine-grade clarity',
    samplePrompt: 'Minimalist coastal modern living room overlooking calm blue sea at sunrise',
  },
  {
    id: 'studio-headshot',
    name: 'Executive Headshot',
    shortDesc: 'Clean founder & LinkedIn portrait',
    category: 'photo',
    thumbnail: '/images/studio/style-portrait.webp',
    promptPrefix: 'Polished executive studio headshot of ',
    promptSuffix:
      ', soft diffused key light, crisp catchlights, neutral architectural backdrop, sharp natural detail, editorial business portrait',
    samplePrompt: 'Approachable tech founder in tailored charcoal blazer, clean bright studio backdrop',
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    shortDesc: 'Rain-slick nocturnal cinema',
    category: 'photo',
    thumbnail: '/images/studio/showcase-edit-after.webp',
    promptPrefix: 'Cinematic nocturnal neon photography of ',
    promptSuffix:
      ', rain-slicked reflections, electric cobalt and magenta rim lighting, atmospheric mist, anamorphic lens flare, high-contrast film still',
    samplePrompt: 'Futuristic electric coupe parked in a rain-lit Tokyo alleyway at midnight',
  },
  {
    id: 'film-analog-35mm',
    name: 'Film Analog 35mm',
    shortDesc: 'Timeless Kodak grain & warmth',
    category: 'photo',
    thumbnail: '/images/studio/showcase-product-2.webp',
    promptPrefix: 'Candid 35mm analog film photograph of ',
    promptSuffix:
      ', Kodak Portra 400 color palette, gentle halation, fine organic film grain, authentic natural lighting, nostalgic editorial frame',
    samplePrompt: 'Sunlit sidewalk espresso bar in Milan on a quiet Sunday morning, 35mm film',
  },
  {
    id: 'food-magazine',
    name: 'Food Magazine',
    shortDesc: 'Mouthwatering overhead editorial',
    category: 'photo',
    thumbnail: '/images/studio/showcase-product-1.webp',
    promptPrefix: 'Bon Appetit editorial food photography of ',
    promptSuffix:
      ', crisp natural window light, rich appetizing textures, handcrafted ceramic plating, linen table styling, shallow depth of field',
    samplePrompt: 'Artisan sourdough tartine with burrata, roasted figs, and drizzled honey on stoneware',
  },

  // ── Illustration & 3D (8 styles) ───────────────────────────────────────
  {
    id: '3d-character-toy',
    name: '3D Character Toy',
    shortDesc: 'Matte vinyl designer collectible',
    category: 'illustration',
    featured: true,
    thumbnail: '/images/studio/style-3d-toy.webp',
    promptPrefix: 'Adorable matte vinyl 3D designer toy figure of ',
    promptSuffix:
      ', soft rounded geometry, tactile ceramic and satin materials, gentle studio rim lighting, clean minimalist pedestal render',
    samplePrompt: 'Friendly cobalt-blue and ceramic-white companion robot with glowing cyan eyes',
  },
  {
    id: 'anime-hero',
    name: 'Anime Hero',
    shortDesc: 'Luminous theatrical key visual',
    category: 'illustration',
    featured: true,
    thumbnail: '/images/studio/style-anime.webp',
    promptPrefix: 'Vibrant modern theatrical anime key visual illustration of ',
    promptSuffix:
      ', crisp cel shading, luminous golden clouds, rich atmospheric depth, expressive cinematic framing',
    samplePrompt: 'Young traveler overlooking a floating harbor city at golden sunset',
  },
  {
    id: 'typography-poster',
    name: 'Bold Typography Poster',
    shortDesc: 'Sharp Swiss graphic print design',
    category: 'illustration',
    thumbnail: '/images/studio/showcase-poster.webp',
    promptPrefix: 'Bold Swiss modernist graphic design poster featuring ',
    promptSuffix:
      ', razor-sharp legible typography, grid-aligned hierarchy, striking color blocking, museum-grade print aesthetic',
    samplePrompt: 'Design conference poster reading "FUTURE CRAFT 2026" in bold cobalt and alabaster',
  },
  {
    id: 'vintage-comic',
    name: 'Vintage Comic Pop-Art',
    shortDesc: 'Halftone ink & retro color plates',
    category: 'illustration',
    thumbnail: '/images/studio/style-anime.webp',
    promptPrefix: 'Retro 1960s comic book pop-art illustration of ',
    promptSuffix:
      ', expressive ink linework, subtle Ben-Day halftone dots, vibrant primary color plates, dynamic graphic composition',
    samplePrompt: 'Retro space explorer discovering a glowing crystal planet, bold comic panel art',
  },
  {
    id: 'claymation-figure',
    name: 'Claymation Figure',
    shortDesc: 'Hand-sculpted stop-motion charm',
    category: 'illustration',
    thumbnail: '/images/studio/style-3d-toy.webp',
    promptPrefix: 'Handcrafted stop-motion claymation diorama of ',
    promptSuffix:
      ', subtle fingerprint clay texture, warm miniature studio lighting, charming tactile proportions, shallow tilt-shift focus',
    samplePrompt: 'Cozy miniature bakery chef pulling a warm croissant tray from a tiny oven',
  },
  {
    id: 'isometric-diorama',
    name: 'Isometric Diorama',
    shortDesc: 'Crisp miniature 3D world tile',
    category: 'illustration',
    thumbnail: '/images/studio/style-arch.webp',
    promptPrefix: 'Clean 3D isometric miniature diorama of ',
    promptSuffix:
      ', ultra-crisp architectural details, soft global illumination, cohesive pastel-and-cobalt palette, floating cutaway base',
    samplePrompt: 'Isometric cutaway of a sunny indie design studio with plants, espresso bar, and dual monitors',
  },
  {
    id: 'watercolor-editorial',
    name: 'Watercolor Editorial',
    shortDesc: 'Expressive ink & wash illustration',
    category: 'illustration',
    thumbnail: '/images/studio/showcase-product-2.webp',
    promptPrefix: 'Editorial watercolor and fine ink illustration of ',
    promptSuffix:
      ', delicate pigment washes, textured cold-press cotton paper, airy negative space, refined storybook elegance',
    samplePrompt: 'Coastal lighthouse framed by wildflowers and drifting sailboats at dawn',
  },
  {
    id: 'chibi-badge',
    name: 'Chibi Character Badge',
    shortDesc: 'Playful transparent avatar cutout',
    category: 'illustration',
    autoTransparent: true,
    badge: 'Transparent PNG',
    thumbnail: '/images/studio/style-sticker.png',
    promptPrefix: 'Cute polished chibi character badge illustration of ',
    promptSuffix:
      ', clean cel highlights, expressive eyes, crisp outline, isolated cutout on a transparent background',
    samplePrompt: 'Cheerful coffee barista shiba inu holding an iced latte, crisp chibi badge',
  },
]

export function getStyleById(id?: string | null): ImageStylePreset | undefined {
  if (!id) return undefined
  return IMAGE_STYLES.find((s) => s.id === id)
}

export function getStylesForTab(tab: ImageStyleTab): ImageStylePreset[] {
  if (tab === 'featured') {
    return IMAGE_STYLES.filter((s) => s.featured)
  }
  return IMAGE_STYLES.filter((s) => s.category === tab)
}

export function buildEffectivePrompt(
  userPrompt: string,
  style?: ImageStylePreset,
  transparent?: boolean,
): string {
  const clean = userPrompt.trim()
  let combined = clean
  if (style) {
    combined = `${style.promptPrefix}${clean}${style.promptSuffix}`
  }
  if (transparent) {
    const lower = combined.toLowerCase()
    if (!lower.includes('transparent background')) {
      combined += ', isolated subject on a transparent background, PNG cutout with alpha transparency, no backdrop'
    } else if (!lower.includes('alpha transparency')) {
      combined += ', PNG cutout with alpha transparency, no backdrop'
    }
  }
  return combined
}

export interface ShowcaseItem {
  id: string
  title: string
  styleId: string
  styleLabel: string
  prompt: string
  imageUrl: string
  transparent?: boolean
  aspectRatio: AspectRatioId
}

export const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'sc-falcon-logo',
    title: 'Apex Falcon Brand Mark',
    styleId: 'minimalist-vector-logo',
    styleLabel: 'Minimalist Vector Logo',
    prompt: 'Minimalist geometric falcon emblem for Apex Cloud, cobalt blue and deep navy',
    imageUrl: '/images/studio/style-logo-vector.png',
    transparent: true,
    aspectRatio: '1:1',
  },
  {
    id: 'sc-astro-sticker',
    title: 'Astronaut Cat Die-Cut',
    styleId: 'die-cut-sticker',
    styleLabel: 'Die-Cut Sticker',
    prompt: 'Tiny astronaut cat holding a glowing golden star, glossy die-cut sticker',
    imageUrl: '/images/studio/style-sticker.png',
    transparent: true,
    aspectRatio: '1:1',
  },
  {
    id: 'sc-3d-bot',
    title: 'Harbor Companion Toy',
    styleId: '3d-character-toy',
    styleLabel: '3D Character Toy',
    prompt: 'Friendly cobalt-blue and ceramic-white companion robot with glowing cyan eyes',
    imageUrl: '/images/studio/style-3d-toy.webp',
    aspectRatio: '1:1',
  },
  {
    id: 'sc-coastal-villa',
    title: 'Sunlit Coastal Villa',
    styleId: 'architectural-digest',
    styleLabel: 'Architectural Digest',
    prompt: 'Minimalist coastal modern living room overlooking calm blue sea at sunrise',
    imageUrl: '/images/studio/style-arch.webp',
    aspectRatio: '1:1',
  },
  {
    id: 'sc-loft-portrait',
    title: 'Golden Hour Loft Portrait',
    styleId: 'golden-hour-portrait',
    styleLabel: 'Golden Hour Portrait',
    prompt: 'Confident creative director in a sunlit minimalist loft, warm afternoon light',
    imageUrl: '/images/studio/style-portrait.webp',
    aspectRatio: '1:1',
  },
  {
    id: 'sc-anime-harbor',
    title: 'Floating Harbor Sunset',
    styleId: 'anime-hero',
    styleLabel: 'Anime Hero',
    prompt: 'Young traveler overlooking a floating harbor city at golden sunset',
    imageUrl: '/images/studio/style-anime.webp',
    aspectRatio: '1:1',
  },
]
