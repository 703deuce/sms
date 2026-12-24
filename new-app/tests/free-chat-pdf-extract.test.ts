import { describe, expect, it } from 'vitest'
import { extractPdfTextFallback } from '@/lib/server/free-chat-pdf'

describe('extractPdfTextFallback', () => {
  it('extracts literal strings from a minimal PDF text stream', () => {
    const fake = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n(Hello QA document) Tj\n(Embedded facts here) Tj\n', 'latin1')
    const text = extractPdfTextFallback(fake)
    expect(text).toContain('Hello QA document')
    expect(text).toContain('Embedded facts here')
  })
})