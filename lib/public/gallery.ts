export const GALLERY_ALBUM_KINDS = ['event', 'programme', 'other'] as const

export type GalleryAlbumKind = (typeof GALLERY_ALBUM_KINDS)[number]

export type GalleryMetadata = {
  album_name: string | null
  album_kind: GalleryAlbumKind
  activity_year: number | null
  is_featured: boolean
}

export type PublicGalleryItem = GalleryMetadata & {
  id: string
  title: string
  caption: string | null
  image_url: string
  published_at: string | null
  sort_order: number
}

export function readGalleryMetadata(formData: FormData): GalleryMetadata | null {
  const name = String(formData.get('album_name') ?? '').trim()
  const kind = String(formData.get('album_kind') ?? 'other')
  const year = String(formData.get('activity_year') ?? '').trim()

  if (
    name.length > 120 ||
    !GALLERY_ALBUM_KINDS.includes(kind as GalleryAlbumKind) ||
    (year !== '' && (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 2200))
  ) {
    return null
  }

  return {
    album_name: name || null,
    album_kind: kind as GalleryAlbumKind,
    activity_year: year === '' ? null : Number(year),
    is_featured: formData.get('is_featured') === 'on',
  }
}

export function galleryAlbumLabel(item: GalleryMetadata): string {
  const name = item.album_name?.trim()
  if (name) return item.activity_year ? `${name} · ${item.activity_year}` : name
  if (item.activity_year) {
    const kind = item.album_kind === 'event' ? 'Events' :
      item.album_kind === 'programme' ? 'Programmes' : 'Highlights'
    return `${item.activity_year} ${kind}`
  }
  return 'Other highlights'
}

export function groupGalleryItems(items: PublicGalleryItem[]) {
  const groups = new Map<string, {
    id: string
    label: string
    kind: GalleryAlbumKind
    items: PublicGalleryItem[]
  }>()

  for (const item of items) {
    const name = item.album_name?.trim() || ''
    const kind = name || item.activity_year ? item.album_kind : 'other'
    const id = JSON.stringify([name.toLocaleLowerCase('en'), kind, item.activity_year])
    let group = groups.get(id)
    if (!group) {
      group = { id, label: galleryAlbumLabel(item), kind, items: [] }
      groups.set(id, group)
    }
    group.items.push(item)
  }

  return [...groups.values()]
}
