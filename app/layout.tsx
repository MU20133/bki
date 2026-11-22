import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'bki — Scientific abstract & manual verification bench',
  description:
    'Scan a reference to verify your topic, expand it through a second reference with its figures, rewrite it in a human voice, run up to 100 compliance tests and export a print-ready PDF and disc package.',
  generator: 'v0.app',
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#e9ecea',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body>
        <script src="https://js.puter.com/v2/" async></script>
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
