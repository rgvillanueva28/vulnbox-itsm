const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi

export function sanitizeHtml(html: string): string {
  return html.replace(SCRIPT_BLOCK, '')
}
