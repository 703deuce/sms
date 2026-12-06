import { DM_Sans, DM_Serif_Display, Fraunces, IBM_Plex_Sans, IBM_Plex_Sans_Condensed, IBM_Plex_Serif } from "next/font/google"

// OFL fonts for the document gallery. Geist already comes from the root layout.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-doc-dm-sans", display: "swap" })
const plexSans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-doc-plex-sans", display: "swap" })
const plexCond = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-doc-plex-cond", display: "swap" })
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-doc-fraunces", display: "swap" })
const dmSerif = DM_Serif_Display({ subsets: ["latin"], weight: "400", variable: "--font-doc-dm-serif", display: "swap" })
const plexSerif = IBM_Plex_Serif({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-doc-plex-serif", display: "swap" })

export const billingFontVars = [dmSans, plexSans, plexCond, fraunces, dmSerif, plexSerif].map((f) => f.variable).join(" ")
