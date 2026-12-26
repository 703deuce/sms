/**
 * Convert standard Markdown replies into clean Slack mrkdwn.
 * Preserves fenced code blocks and inline code spans verbatim.
 */
export function markdownToMrkdwn(markdown: string): string {
  if (!markdown) return ''

  const codeBlocks: string[] = []
  let text = markdown.replace(/\r\n/g, '\n')

  // 1. Stash fenced code blocks so inner syntax is untouched
  text = text.replace(/```[a-zA-Z0-9_+-]*\n?([\s\S]*?)```/g, (_m, inner: string) => {
    const idx = codeBlocks.length
    codeBlocks.push('```\n' + inner.trimEnd() + '\n```')
    return '@@SLACK_CODEBLOCK_' + idx + '@@'
  })

  // 2. Stash inline code spans
  const inlineCodes: string[] = []
  text = text.replace(/`([^`\n]+)`/g, (_m, inner: string) => {
    const idx = inlineCodes.length
    inlineCodes.push('`' + inner + '`')
    return '@@SLACK_INLINECODE_' + idx + '@@'
  })

  // 3. Stash markdown links [label](url) -> Slack <url|label>
  const links: string[] = []
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
    const idx = links.length
    const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '/')
    links.push('<' + url + '|' + safeLabel + '>')
    return '@@SLACK_LINK_' + idx + '@@'
  })

  // 4. Preserve existing Slack tokens like <@U123>, <#C123|chan>, <https://...>
  const slackTokens: string[] = []
  text = text.replace(/<([@#!]?[A-Za-z0-9_.:/?=&%+-]+(?:\|[^>\n]+)?)>/g, (match) => {
    const idx = slackTokens.length
    slackTokens.push(match)
    return '@@SLACK_TOKEN_' + idx + '@@'
  })

  // 5. Escape bare &, <, > in plain text
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  // 6. Convert headings (# Title) -> *Title*
  text = text.replace(/^#{1,6}\s+(.+)$/gm, '*$1*')

  // 7. Convert bold (**text** or __text__) -> *text*
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
  text = text.replace(/__([^_\n]+)__/g, '*$1*')

  // 8. Convert strikethrough (~~text~~) -> ~text~
  text = text.replace(/~~([^~\n]+)~~/g, '~$1~')

  // 9. Convert horizontal rules
  text = text.replace(/^(?:---|___|\*\*\*)\s*$/gm, '────────')

  // 10. Convert bullet list dashes to clean bullets
  text = text.replace(/^(\s*)[-*]\s+/gm, '$1• ')

  // 11. Restore stashed tokens
  text = text.replace(/@@SLACK_TOKEN_(\d+)@@/g, (_m, idx) => slackTokens[Number(idx)] ?? '')
  text = text.replace(/@@SLACK_LINK_(\d+)@@/g, (_m, idx) => links[Number(idx)] ?? '')
  text = text.replace(/@@SLACK_INLINECODE_(\d+)@@/g, (_m, idx) => inlineCodes[Number(idx)] ?? '')
  text = text.replace(/@@SLACK_CODEBLOCK_(\d+)@@/g, (_m, idx) => codeBlocks[Number(idx)] ?? '')

  return text.trim()
}

/**
 * Split long Slack mrkdwn replies into chunks <= maxChars (Slack limit is 4000 chars).
 */
export function splitSlackMessage(mrkdwn: string, maxChars = 3800): string[] {
  const clean = mrkdwn.trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [clean]

  const chunks: string[] = []
  let rest = clean
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf('\n\n', maxChars)
    if (cut < Math.floor(maxChars * 0.4)) cut = rest.lastIndexOf('\n', maxChars)
    if (cut < Math.floor(maxChars * 0.4)) cut = maxChars
    chunks.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  if (rest) chunks.push(rest)
  return chunks
}
