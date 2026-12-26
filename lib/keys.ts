// Checks the keys from the Vercel settings.

/**
 * Websites often show a key with dots, such as "abc••••". A copy of that is not the whole key. The dots
 * cannot even be sent, so without this check the only sign of it would be "no answer".
 */
export function isCompleteKey(key: string): boolean {
  return /^[\x20-\x7e]+$/.test(key.trim())
}
