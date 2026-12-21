import test from 'node:test'
import assert from 'node:assert/strict'
import {
  galleryAlbumLabel,
  groupGalleryItems,
  readGalleryMetadata,
  type PublicGalleryItem,
} from '../lib/public/gallery.ts'

function form(entries: Record<string, string> = {}) {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}
function item(id: string, metadata: Partial<PublicGalleryItem> = {}): PublicGalleryItem {
  return {
    id, title: 'Photo ' + id, caption: null, image_url: 'https://example.test/photo.jpg',
    published_at: null, sort_order: 0, album_name: null, album_kind: 'other',
    activity_year: null, is_featured: false, ...metadata,
  }
}
test('empty metadata preserves legacy gallery defaults', () => {
  assert.deepEqual(readGalleryMetadata(form()), {
    album_name: null, album_kind: 'other', activity_year: null, is_featured: false,
  })
})
test('validated featured event metadata trims album title and parses year', () => {
  assert.deepEqual(readGalleryMetadata(form({
    album_name: '  Awards Night  ', album_kind: 'event',
    activity_year: '2021', is_featured: 'on',
  })), {
    album_name: 'Awards Night', album_kind: 'event', activity_year: 2021, is_featured: true,
  })
})
test('invalid years, unknown kinds and long album names are rejected', () => {
  for (const year of ['1899', '2201', '2e3', '2021.5', 'hello']) {
    assert.equal(readGalleryMetadata(form({ activity_year: year })), null)
  }
  assert.equal(readGalleryMetadata(form({ album_kind: 'wrong' })), null)
  assert.equal(readGalleryMetadata(form({ album_name: 'a'.repeat(121) })), null)
})
test('album names are grouped case-insensitively within the same year and type', () => {
  const groups = groupGalleryItems([
    item('a', { album_name: ' Awards ', album_kind: 'event', activity_year: 2021 }),
    item('b', { album_name: 'awards', album_kind: 'event', activity_year: 2021 }),
    item('c', { album_name: 'Awards', album_kind: 'event', activity_year: 2022 }),
    item('d', { album_name: 'Awards', album_kind: 'programme', activity_year: 2021 }),
  ])
  assert.equal(groups.length, 3)
  assert.equal(groups[0].label, 'Awards · 2021')
  assert.deepEqual(groups[0].items.map((entry) => entry.id), ['a','b'])
  assert.equal(groups[1].label, 'Awards · 2022')
  assert.equal(groups[2].kind, 'programme')
})
test('year-only and unclassified records remain visible in meaningful groups', () => {
  const groups = groupGalleryItems([
    item('a', { activity_year: 2021, album_kind: 'event' }),
    item('b'), item('c', { album_kind: 'programme' }),
  ])
  assert.equal(groups[0].label, '2021 Events')
  assert.equal(groups[1].label, 'Other highlights')
  assert.equal(groups[1].items.length, 2)
  assert.equal(galleryAlbumLabel(item('d', { activity_year: 2023, album_kind: 'programme' })), '2023 Programmes')
})
