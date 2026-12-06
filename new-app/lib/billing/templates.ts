/**
 * The document template gallery. These ids, accents and font pairings mirror billing-svc/src/tpl.rs so the web view,
 * the PDF and the email all pick the same design. Accent values are brand data, not UI chrome.
 */
export type TemplateId = "modern" | "classic" | "bold" | "minimal" | "trades" | "creative"
export type FontId = "geist" | "dm-sans" | "plex-sans" | "plex-condensed" | "fraunces" | "dm-serif" | "plex-serif"

export type TemplateInfo = { id: TemplateId; name: string; tagline: string; accent: string; heading: FontId; body: FontId }

export const TEMPLATES: TemplateInfo[] = [
  { id: "modern", name: "Modern", tagline: "Gradient edge, light oversized amount, quiet ruled table.", accent: "#1652f0", heading: "geist", body: "geist" },
  { id: "classic", name: "Classic", tagline: "Centered serif masthead with a double rule and a framed total.", accent: "#7a2e2e", heading: "fraunces", body: "plex-sans" },
  { id: "bold", name: "Bold", tagline: "Full-width color header with a giant total in white.", accent: "#0b5fff", heading: "dm-sans", body: "dm-sans" },
  { id: "minimal", name: "Minimal", tagline: "Editorial label column, hairlines, nothing extra.", accent: "#111827", heading: "geist", body: "geist" },
  { id: "trades", name: "Trades", tagline: "Dark header, side stripe, striped work table and sign-off lines.", accent: "#e8590c", heading: "plex-condensed", body: "plex-sans" },
  { id: "creative", name: "Creative", tagline: "Serif display type, color shapes and a floating amount card.", accent: "#6d3df5", heading: "dm-serif", body: "dm-sans" },
]

export const FONTS: { id: FontId; name: string; css: string }[] = [
  { id: "geist", name: "Geist", css: "var(--font-geist-sans), Helvetica, Arial, sans-serif" },
  { id: "dm-sans", name: "DM Sans", css: "var(--font-doc-dm-sans), Helvetica, Arial, sans-serif" },
  { id: "plex-sans", name: "IBM Plex Sans", css: "var(--font-doc-plex-sans), Helvetica, Arial, sans-serif" },
  { id: "plex-condensed", name: "IBM Plex Sans Condensed", css: "var(--font-doc-plex-cond), 'Arial Narrow', Arial, sans-serif" },
  { id: "fraunces", name: "Fraunces", css: "var(--font-doc-fraunces), Georgia, serif" },
  { id: "dm-serif", name: "DM Serif Display", css: "var(--font-doc-dm-serif), Georgia, serif" },
  { id: "plex-serif", name: "IBM Plex Serif", css: "var(--font-doc-plex-serif), Georgia, serif" },
]

export const fontCss = (id?: string | null) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).css
export const templateById = (id?: string | null) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]

function luminance(hex: string) {
  const h = hex.replace("#", "")
  if (h.length !== 6) return 0
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** text color that stays readable on a brand accent: returns a CSS color for inline style */
export const onAccent = (accent: string) => (luminance(accent) > 0.45 ? "#0b1f33" : "#ffffff")
export const isHex = (v: string | undefined | null): v is string => !!v && /^#[0-9a-fA-F]{6}$/.test(v)
