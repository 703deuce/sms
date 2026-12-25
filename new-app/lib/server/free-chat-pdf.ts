/**
 * PDF text extraction for Free Chat attachments.
 * Prior bug: PDF-only uploads were routed through Muse multimodal (textAttachmentsOnly), which dropped
 * harness web_search and often failed to surface file text reliably; empty pdftotext without fallback
 * also produced blank attachment.text. Harness path + this module fixes both.
 */
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export function extractPdfTextFallback(buf: Buffer): string {
  const latin = buf.toString('latin1')
  const chunks: string[] = []
  const re = /\(([^()\\]|\\.)*\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(latin)) !== null && chunks.length < 2000) {
    const inner = m[0]
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\t/g, ' ')
      .replace(/\\([()\\])/g, '$1')
    if (/[A-Za-z0-9]/.test(inner)) chunks.push(inner)
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim()
}

export async function extractPdfText(buf: Buffer): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'fc-pdf-'))
  try {
    const pdfPath = join(dir, 'doc.pdf')
    await writeFile(pdfPath, buf)
    const { stdout } = await execFileAsync('pdftotext', ['-layout', pdfPath, '-'], {
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
    })
    const cleaned = stdout.trim()
    if (cleaned) return cleaned
  } catch {
    // pdftotext missing or unusual PDF — fall back to literal stream parse
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
  return extractPdfTextFallback(buf)
}