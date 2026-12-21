import type { GalleryUploadDescriptor } from '@/lib/cms/gallery-bulk'

export const EVENT_FLYER_BUCKET = 'public-site-media'

const extensions: Record<GalleryUploadDescriptor['mimeType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function isEventFlyerUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

// Every upload is isolated to an authenticated manager, event and file ID.
export function eventFlyerPath(eventId: string, userId: string, file: GalleryUploadDescriptor) {
  return `events/flyers/${eventId.toLowerCase()}/${userId.toLowerCase()}/${file.id}.${extensions[file.mimeType]}`
}

export function normalizeEventFlyerUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const url = value.trim()
  if (!url || url.length > 4000) return null
  try {
    const parsed = new URL(url)
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null
    return parsed.href
  } catch {
    return null
  }
}

export function matchesEventFlyerObject(
  metadata: Record<string, unknown> | null | undefined,
  file: GalleryUploadDescriptor,
) {
  const mime = metadata?.mimetype ?? metadata?.contentType ?? metadata?.content_type
  return Number(metadata?.size) === file.size && mime === file.mimeType
}

export function flyerUpdateDecision(current: string | null, expected: string | null, next: string | null) {
  if (current === next) return 'unchanged'
  if (current !== expected) return 'conflict'
  return 'update'
}
