import type { GalleryAlbumKind, GalleryMetadata } from '@/lib/public/gallery'

export const MAX_GALLERY_FILE_BYTES = 5 * 1024 * 1024
export const MAX_GALLERY_BATCH_FILES = 50
export const MAX_GALLERY_TITLE_LENGTH = 180
export const MAX_GALLERY_CAPTION_LENGTH = 1500

const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

export type GalleryImageMime = keyof typeof EXTENSIONS

export type GalleryUploadDescriptor = {
  id: string
  mimeType: GalleryImageMime
  size: number
}

export type GalleryAlbumOption = {
  key: string
  album_name: string | null
  album_kind: GalleryAlbumKind
  activity_year: number | null
}

export function galleryFileError(mimeType: unknown, size: unknown): string | null {
  if (typeof mimeType !== 'string' || !Object.hasOwn(EXTENSIONS, mimeType)) {
    return 'Only JPEG, PNG and WebP images are supported.'
  }
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || size > MAX_GALLERY_FILE_BYTES) {
    return 'Each image must be larger than 0 bytes and no more than 5 MB.'
  }
  return null
}

export function parseGalleryUploadDescriptor(value: unknown): GalleryUploadDescriptor | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, mimeType, size } = value as Record<string, unknown>
  if (
    typeof id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
    galleryFileError(mimeType, size)
  ) return null
  return { id: id.toLowerCase(), mimeType: mimeType as GalleryImageMime, size: size as number }
}

export function galleryBulkStoragePath(userId: string, file: GalleryUploadDescriptor) {
  return `gallery/bulk/${userId}/${file.id}.${EXTENSIONS[file.mimeType]}`
}

export function defaultGalleryTitle(filename: string) {
  const title = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return (title || 'Gallery image').slice(0, MAX_GALLERY_TITLE_LENGTH)
}

export function getGalleryAlbumOptions(rows: Partial<GalleryMetadata>[]): GalleryAlbumOption[] {
  const options = new Map<string, GalleryAlbumOption>()
  for (const row of rows) {
    const name = typeof row.album_name === 'string' ? row.album_name.trim() || null : null
    const year = typeof row.activity_year === 'number' && Number.isInteger(row.activity_year) ? row.activity_year : null
    if (!name && year === null) continue
    const kind: GalleryAlbumKind = row.album_kind === 'event' || row.album_kind === 'programme' ? row.album_kind : 'other'
    const key = JSON.stringify([name?.toLocaleLowerCase('en') ?? '', kind, year])
    if (!options.has(key)) options.set(key, { key, album_name: name, album_kind: kind, activity_year: year })
  }
  return [...options.values()].sort((a, b) =>
    (b.activity_year ?? 0) - (a.activity_year ?? 0) ||
    (a.album_name ?? '').localeCompare(b.album_name ?? '')
  )
}
