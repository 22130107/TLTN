/**
 * Validate that an image URL uses a safe protocol (https:, http:, or app-relative /).
 * Rejects javascript:, vbscript:, data:, file:, and malformed schemes.
 */
export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true
  }

  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

/**
 * Return the trimmed URL if safe, otherwise fall back to a safe default asset.
 */
export function sanitizeImageUrl(
  url: string | undefined | null,
  fallback = "/img/card-sakura.png",
): string {
  if (!url || !isSafeImageUrl(url)) {
    return fallback
  }
  return url.trim()
}
