/**
 * Strict Content Security Policy support. An app whose policy forbids inline
 * styles (`style-src 'self' 'nonce-…'`, no 'unsafe-inline') gives Noodle the
 * page's nonce, either per component (CodeEditor `cspNonce`) or once for the
 * whole page in a meta tag:
 *
 *   <meta name="csp-nonce" content="…the nonce…">
 *
 * Components that must inject a <style> element (CodeMirror's base theme) tag
 * it with this nonce, so the browser applies it.
 */
export function cspNonce(): string | undefined {
  if (typeof document === 'undefined') return undefined
  const meta = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')
  // Browsers hide a nonce attribute's value from script, but a meta tag's content is readable.
  return meta?.content || meta?.nonce || undefined
}
