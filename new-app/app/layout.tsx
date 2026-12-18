import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { ChunkLoadRecovery } from '@/components/chunk-load-recovery'
import { TraceBridge } from '@/components/trace-bridge'
import './globals.css'

/**
 * Runs before React hydrates. If the page's own JS or CSS 404s during/after a deploy (HTML from one container, assets from
 * another), hydration never happens, so ChunkLoadRecovery (a hook) can't run. This inline guard reloads once per 60s then;
 * it shares ChunkLoadRecovery's sessionStorage key so the two never reload twice.
 */
const STALE_ASSET_GUARD = `(function(){var K='transovo-chunk-reload';function go(){try{var t=+sessionStorage.getItem(K)||0;if(Date.now()-t<60000)return;sessionStorage.setItem(K,String(Date.now()))}catch(e){}location.reload()}addEventListener('error',function(e){var t=e.target;if(t&&(t.tagName==='SCRIPT'||t.tagName==='LINK')){var u=t.src||t.href||'';if(u.indexOf('/_next/static/')>-1)go()}},true)})()`

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans', display: 'swap' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Transovo', template: '%s · Transovo' },
  description: 'Autonomous AI that researches, builds and executes inside its own isolated computer: The Agent, The Builder and Security, with Free Chat as the front door.',
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }] },
  appleWebApp: { capable: true, title: 'Transovo', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0f0f12' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: STALE_ASSET_GUARD }} />
      </head>
      <body className="bg-background font-sans text-foreground antialiased">
        {/*
          Light is the default since Dec 5 2026 (GB-154, Stripe-study redesign). The storage key changed so browsers
          that saved the old dark default start light; the theme menu still offers Dark.
        */}
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          storageKey="transovo-theme-v2"
          disableTransitionOnChange
        >
          <TooltipProvider>
            <ChunkLoadRecovery />
            {process.env.TRACE_OFF !== '1' && <TraceBridge />}
            {children}
          </TooltipProvider>
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
