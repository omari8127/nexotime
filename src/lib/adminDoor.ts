/**
 * The owner's panel has no public address: it lives at /p/<secret word>. Only the SHA-256 of that
 * word is in the code (this repository and the built files), so neither reveals it. This only keeps
 * strangers from finding the door; what protects the data is the database (migration 017: owner
 * account plus a code from their phone).
 *
 * To change the address, set VITE_ADMIN_PATH_HASH to the SHA-256 of the new word (16+ letters or
 * numbers, lowercase) and deploy again.
 */
const DEFAULT_HASH = '1313d291acea5935262ada0d7b09c25e0caa0ad9e1f7c75780fc819c776b4d73'

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function isAdminPath(
  pathname: string,
  expected: string = (import.meta.env.VITE_ADMIN_PATH_HASH as string | undefined) || DEFAULT_HASH,
): Promise<boolean> {
  const word = /^\/p\/([a-z0-9]{16,64})\/?$/.exec(pathname)?.[1]
  return word ? (await sha256Hex(word)) === expected.toLowerCase() : false
}
