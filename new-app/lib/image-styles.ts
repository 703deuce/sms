export type ImageStyleTab = 'loras' | 'featured' | 'logos' | 'photo' | 'illustration'

export type AspectRatioId = '1:1' | '16:9' | '9:16' | '4:3' | '3:4'

export const ALLOWED_MING_LORAS = [
  'transovo-3d-character',
  'anime-manga-hero',
  'die-cut-stickers',
  'claymation-toy-figure',
  'cyberpunk-neon-cinematic',
  'vintage-comic-popart',
  'studio-executive-portrait',
] as const

export type MingLoraId = (typeof ALLOWED_MING_LORAS)[number]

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
  { id: '9:16', label: '9:16', width: 720, height: 1280, hint: 'Tall' },
  { id: '3:4', label: '3:4', width: 864, height: 1152, hint: 'Portrait' },
  { id: '4:3', label: '4:3', width: 1152, height: 864, hint: 'Classic' },
]

export interface ImageStylePreset {
  id: string
  name: string
  shortDesc: string
  category: Exclude<ImageStyleTab, 'featured' | 'loras'>
  featured?: boolean
  autoTransparent?: boolean
  thumbnail: string
  promptPrefix: string
  promptSuffix: string
  samplePrompt: string
  badge?: string
  /** Trained custom Ming LoRA adapter ID (shipped in transovo-ming-int8 v6) */
  lora?: MingLoraId
  /** Recommended LoRA weight scale */
  loraScale?: number
  /** Trigger token trained with this LoRA */
  trigger?: string
}

export const STYLE_TABS: { id: ImageStyleTab; label: string; pill?: string }[] = [
  { id: 'loras', label: 'Signature Styles', pill: '7' },
  { id: 'featured', label: 'Featured' },
  { id: 'logos', label: 'Logos & PNG', pill: 'Alpha' },
  { id: 'photo', label: 'Photo & Cinema' },
  { id: 'illustration', label: 'Illustration & 3D' },
]

export const IMAGE_STYLES: ImageStylePreset[] = [
  // ── 7 Winning Custom Ming LoRA Styles (Serverless v6) ──────────────────
  {
    id: 'transovo-3d-character',
    name: 'Transovo 3D Character',
    shortDesc: 'Tactile stylized 3D character render',
    category: 'illustration',
    featured: true,
    badge: 'Signature',
    lora: 'transovo-3d-character',
    loraScale: 0.85,
    trigger: 'trsv3d',
    thumbnail: '/images/showcase/thumb-transovo-3d-character.webp',
    promptPrefix: 'trsv3d, ',
    promptSuffix: ', warm cinematic studio lighting, tactile matte materials, expressive stylized 3D character design',
    samplePrompt: 'A confident young astronaut holding a glowing star lantern, warm cinematic studio lighting',
  },
  {
    id: 'anime-manga-hero',
    name: 'Anime Manga Hero',
    shortDesc: 'Theatrical anime key visual',
    category: 'illustration',
    featured: true,
    badge: 'Signature',
    lora: 'anime-manga-hero',
    loraScale: 0.85,
    trigger: 'trsvanime',
    thumbnail: '/images/showcase/thumb-anime-manga-hero.webp',
    promptPrefix: 'trsvanime, ',
    promptSuffix: ', dramatic golden hour sky, crisp cel shading, luminous cinematic anime key visual',
    samplePrompt: 'A determined young hero with a glowing blade standing on a windy rooftop at golden hour',
  },
  {
    id: 'die-cut-stickers',
    name: 'Die-Cut Stickers',
    shortDesc: 'Glossy vinyl cutout with crisp border',
    category: 'logos',
    featured: true,
    autoTransparent: true,
    badge: 'Cutout PNG',
    lora: 'die-cut-stickers',
    loraScale: 0.85,
    trigger: 'trsvsticker',
    thumbnail: '/images/showcase/thumb-die-cut-stickers.webp',
    promptPrefix: 'trsvsticker, ',
    promptSuffix: ', thick crisp white die-cut sticker border, glossy vinyl finish, isolated on transparent background',
    samplePrompt: 'An adorable corgi wearing sunglasses riding a skateboard',
  },
  {
    id: 'claymation-toy-figure',
    name: 'Claymation Toy Figure',
    shortDesc: 'Hand-sculpted stop-motion charm',
    category: 'illustration',
    featured: true,
    badge: 'Signature',
    lora: 'claymation-toy-figure',
    loraScale: 0.85,
    trigger: 'trsvclay',
    thumbnail: '/images/showcase/thumb-claymation-toy-figure.webp',
    promptPrefix: 'trsvclay, ',
    promptSuffix: ', handcrafted polymer clay texture, miniature studio lighting, tactile stop-motion figure',
    samplePrompt: 'A friendly little chef panda holding a steaming bowl of ramen',
  },
  {
    id: 'cyberpunk-neon-cinematic',
    name: 'Cyberpunk Neon Cinema',
    shortDesc: 'Rain-slick nocturnal neo-Tokyo cinema',
    category: 'photo',
    featured: true,
    badge: 'Signature',
    lora: 'cyberpunk-neon-cinematic',
    loraScale: 0.85,
    trigger: 'trsvcyber',
    thumbnail: '/images/showcase/thumb-cyberpunk-neon-cinematic.webp',
    promptPrefix: 'trsvcyber, ',
    promptSuffix: ', rain-slicked neon reflections, electric cyan and magenta rim light, cinematic anamorphic frame',
    samplePrompt: 'A stylish cybernetic courier in a glowing visor jacket standing on a rain-slicked Tokyo street at night',
  },
  {
    id: 'vintage-comic-popart',
    name: 'Vintage Comic Pop-Art',
    shortDesc: 'Halftone ink & retro color plates',
    category: 'illustration',
    featured: true,
    badge: 'Signature',
    lora: 'vintage-comic-popart',
    loraScale: 0.85,
    trigger: 'trsvcomic',
    thumbnail: '/images/showcase/thumb-vintage-comic-popart.webp',
    promptPrefix: 'trsvcomic, ',
    promptSuffix: ', bold retro ink linework, halftone dots, dynamic vintage comic book pop-art',
    samplePrompt: 'A glamorous retro superhero leaping across a dramatic starburst sky',
  },
  {
    id: 'studio-executive-portrait',
    name: 'Studio Executive Portrait',
    shortDesc: 'Editorial founder & campaign portrait',
    category: 'photo',
    featured: true,
    badge: 'Signature',
    lora: 'studio-executive-portrait',
    loraScale: 0.85,
    trigger: 'trsvportrait',
    thumbnail: '/images/showcase/thumb-studio-executive-portrait.webp',
    promptPrefix: 'trsvportrait, ',
    promptSuffix: ', soft diffused studio key light, tailored editorial photography, crisp natural catchlights',
    samplePrompt: 'A charismatic creative director in a tailored dark jacket, soft editorial studio lighting',
  },

  // ── Logos & Brand (Transparent PNG native Ming) ────────────────────────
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
    thumbnail: '/images/studio/style-luxury-wordmark.webp',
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

  // ── Photo & Cinema (Native Ming) ───────────────────────────────────────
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
    thumbnail: '/images/studio/style-food-magazine.webp',
    promptPrefix: 'Bon Appetit editorial food photography of ',
    promptSuffix:
      ', crisp natural window light, rich appetizing textures, handcrafted ceramic plating, linen table styling, shallow depth of field',
    samplePrompt: 'Artisan sourdough tartine with burrata, roasted figs, and drizzled honey on stoneware',
  },

  // ── Illustration & 3D (Native Ming) ────────────────────────────────────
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
    id: 'isometric-diorama',
    name: 'Isometric Diorama',
    shortDesc: 'Crisp miniature 3D world tile',
    category: 'illustration',
    thumbnail: '/images/studio/style-isometric-diorama.webp',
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
    thumbnail: '/images/studio/style-watercolor-editorial.webp',
    promptPrefix: 'Editorial watercolor and fine ink illustration of ',
    promptSuffix:
      ', delicate pigment washes, textured cold-press cotton paper, airy negative space, refined storybook elegance',
    samplePrompt: 'Coastal lighthouse framed by wildflowers and drifting sailboats at dawn',
  },
]

const LEGACY_STYLE_ALIASES: Record<string, string> = {
  'die-cut-sticker': 'die-cut-stickers',
  '3d-character-toy': 'transovo-3d-character',
  'anime-hero': 'anime-manga-hero',
  'vintage-comic': 'vintage-comic-popart',
  'claymation-figure': 'claymation-toy-figure',
  'cyberpunk-neon': 'cyberpunk-neon-cinematic',
  'studio-headshot': 'studio-executive-portrait',
}

export const LORA_STYLES: ImageStylePreset[] = IMAGE_STYLES.filter((s) => Boolean(s.lora))

export function getStyleById(id?: string | null): ImageStylePreset | undefined {
  if (!id) return undefined
  const resolvedId = LEGACY_STYLE_ALIASES[id] ?? id
  return IMAGE_STYLES.find((s) => s.id === resolvedId)
}

export function getStylesForTab(tab: ImageStyleTab): ImageStylePreset[] {
  if (tab === 'loras') {
    return LORA_STYLES
  }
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
    if (style.lora && style.trigger) {
      const hasTrigger = clean.toLowerCase().includes(style.trigger.toLowerCase())
      combined = hasTrigger ? clean : `${style.trigger}, ${clean}`
    } else {
      combined = `${style.promptPrefix}${clean}${style.promptSuffix}`
    }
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
  lora?: MingLoraId
  prompt: string
  imageUrl: string
  width: number
  height: number
  transparent?: boolean
  aspectRatio: AspectRatioId
  category: 'loras' | 'logos' | 'photo' | 'illustration'
}

export const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'sc-tall-atrium',
    title: 'Travertine Atrium Editorial',
    styleId: 'golden-hour-portrait',
    styleLabel: 'Golden Hour Portrait',
    prompt: 'Editorial high-fashion portrait in a sunlit minimalist travertine atrium, crisp architectural shadows, warm morning light',
    imageUrl: '/images/showcase/showcase-tall-9x16.webp',
    width: 720,
    height: 1280,
    aspectRatio: '9:16',
    category: 'photo',
  },
  {
    id: 'sc-lora-cyberpunk',
    title: 'Neo-Tokyo Rain Courier',
    styleId: 'cyberpunk-neon-cinematic',
    styleLabel: 'Cyberpunk Neon Cinema',
    lora: 'cyberpunk-neon-cinematic',
    prompt: 'A stylish cybernetic courier in a glowing visor jacket standing on a rain-slicked Tokyo street at night',
    imageUrl: '/images/showcase/lora-cyberpunk-neon-cinematic.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-wide-neon',
    title: 'Midnight Neon Boulevard',
    styleId: 'cyberpunk-neon-cinematic',
    styleLabel: 'Cyberpunk Neon Cinema',
    lora: 'cyberpunk-neon-cinematic',
    prompt: 'Cinematic nocturnal cyberpunk Tokyo avenue after rain, glowing cobalt and magenta neon reflections on wet asphalt, futuristic electric coupe',
    imageUrl: '/images/showcase/showcase-wide-16x9.webp',
    width: 1280,
    height: 720,
    aspectRatio: '16:9',
    category: 'loras',
  },
  {
    id: 'sc-portrait-perfume',
    title: 'SOLIS Crystal Perfume',
    styleId: 'editorial-product',
    styleLabel: 'Editorial Product Studio',
    prompt: 'SOLIS faceted crystal perfume bottle filled with golden amber fragrance, resting on a warm travertine stone plinth in golden studio light with soft palm-leaf shadows',
    imageUrl: '/images/showcase/showcase-portrait-3x4.webp',
    width: 864,
    height: 1152,
    aspectRatio: '3:4',
    category: 'photo',
  },
  {
    id: 'sc-lora-3d-astro',
    title: 'Star Lantern Astronaut',
    styleId: 'transovo-3d-character',
    styleLabel: 'Transovo 3D Character',
    lora: 'transovo-3d-character',
    prompt: 'A confident young astronaut holding a glowing star lantern, warm cinematic studio lighting',
    imageUrl: '/images/showcase/lora-transovo-3d-character.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-lora-sticker',
    title: 'Cool Corgi Puppy Die-Cut',
    styleId: 'die-cut-stickers',
    styleLabel: 'Die-Cut Stickers',
    lora: 'die-cut-stickers',
    prompt: 'A happy sitting corgi puppy wearing gold sunglasses and a red paisley bandana, thick white die-cut sticker border, crisp cartoon illustration',
    imageUrl: '/images/showcase/lora-die-cut-stickers.png',
    width: 1024,
    height: 1024,
    transparent: true,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-landscape-pavilion',
    title: 'Cliffside Coastal Pavilion',
    styleId: 'architectural-digest',
    styleLabel: 'Architectural Digest',
    prompt: 'Serene modernist coastal pavilion overlooking a calm blue sea at golden sunrise, warm oak and limestone',
    imageUrl: '/images/showcase/showcase-landscape-4x3.webp',
    width: 1152,
    height: 864,
    aspectRatio: '4:3',
    category: 'photo',
  },
  {
    id: 'sc-lora-portrait',
    title: 'Editorial Creative Director',
    styleId: 'studio-executive-portrait',
    styleLabel: 'Studio Executive Portrait',
    lora: 'studio-executive-portrait',
    prompt: 'A charismatic creative director in a tailored dark jacket, soft editorial studio lighting',
    imageUrl: '/images/showcase/lora-studio-executive-portrait.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-lora-anime',
    title: 'Golden Hour Rooftop Blade',
    styleId: 'anime-manga-hero',
    styleLabel: 'Anime Manga Hero',
    lora: 'anime-manga-hero',
    prompt: 'A determined young hero with a glowing blade standing on a windy rooftop at golden hour',
    imageUrl: '/images/showcase/lora-anime-manga-hero.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-falcon-logo',
    title: 'Apex Falcon Brand Mark',
    styleId: 'minimalist-vector-logo',
    styleLabel: 'Minimalist Vector Logo',
    prompt: 'Minimalist geometric falcon emblem for Apex Cloud, cobalt blue and deep navy',
    imageUrl: '/images/studio/style-logo-vector.png',
    width: 1024,
    height: 1024,
    transparent: true,
    aspectRatio: '1:1',
    category: 'logos',
  },
  {
    id: 'sc-lora-clay',
    title: 'Ramen Chef Panda',
    styleId: 'claymation-toy-figure',
    styleLabel: 'Claymation Toy Figure',
    lora: 'claymation-toy-figure',
    prompt: 'A friendly little chef panda holding a steaming bowl of ramen, handcrafted stop-motion clay figure',
    imageUrl: '/images/showcase/lora-claymation-toy-figure.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-lora-comic',
    title: 'Retro Jetpack Hero BOOM!',
    styleId: 'vintage-comic-popart',
    styleLabel: 'Vintage Comic Pop-Art',
    lora: 'vintage-comic-popart',
    prompt: 'A retro pop-art comic jetpack hero soaring over a city skyline beside a bold BOOM! action burst, vintage comic pop-art',
    imageUrl: '/images/showcase/lora-vintage-comic-popart.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'loras',
  },
  {
    id: 'sc-glass-icon',
    title: 'Sapphire Compass App Icon',
    styleId: 'app-icon-glass',
    styleLabel: 'App Icon / Glass Squircle',
    prompt: 'Frosted cobalt glass compass app icon with soft glowing rim',
    imageUrl: '/images/studio/showcase-glass-icon.png',
    width: 1024,
    height: 1024,
    transparent: true,
    aspectRatio: '1:1',
    category: 'logos',
  },
  {
    id: 'sc-poster',
    title: 'Swiss Craft Conference Poster',
    styleId: 'typography-poster',
    styleLabel: 'Bold Typography Poster',
    prompt: 'Design conference poster reading "FUTURE CRAFT 2026" in bold cobalt and alabaster',
    imageUrl: '/images/studio/showcase-poster.webp',
    width: 1024,
    height: 1024,
    aspectRatio: '1:1',
    category: 'illustration',
  },
]


export const AUTO_SURPRISE_PROMPTS: string[] = [
  'Minimalist ceramic espresso cup on a sunlit travertine table with crisp morning palm shadows, editorial product photography',
  'Sculptural cobalt glass geometric falcon emblem, crisp studio rim lighting, isolated transparent PNG',
  'Sun-drenched Mediterranean coastal courtyard with olive trees and limestone arches at golden hour, architectural photography',
  'Playful handcrafted clay figurine of a barista fox pouring latte art, warm studio softbox lighting',
  'Editorial botanical perfume bottle filled with amber liquid on frosted glass, delicate water droplets, luxury campaign shot',
  'Clean Swiss modernist design festival poster with bold geometric waves in cobalt blue and alabaster',
]

export const QUICK_EDIT_CHIPS: { label: string; prompt: string; transparent?: boolean }[] = [
  {
    label: 'Remove background',
    prompt: 'Isolate the main subject cleanly on a pure transparent background with crisp edges',
    transparent: true,
  },
  {
    label: 'Golden hour lighting',
    prompt: 'Transform the lighting to warm golden hour sunlight with soft cinematic rim highlights',
  },
  {
    label: 'Studio product backdrop',
    prompt: 'Place the subject on a clean luxury architectural travertine plinth with soft studio lighting',
  },
  {
    label: 'Make it 3D clay',
    prompt: 'Restyle the subject as a tactile handcrafted stop-motion 3D clay figurine with matte studio lighting',
  },
]
