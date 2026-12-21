import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaultGalleryTitle,
  galleryBulkStoragePath,
  galleryFileError,
  getGalleryAlbumOptions,
  MAX_GALLERY_FILE_BYTES,
  MAX_GALLERY_TITLE_LENGTH,
  parseGalleryUploadDescriptor,
} from '../lib/cms/gallery-bulk.ts'

const id = 'd7ad31ca-4c66-4ebf-b922-2b19dfb9ef00'

test('allows the storage bucket image types and exact size limit', () => {
  for (const mime of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(galleryFileError(mime, MAX_GALLERY_FILE_BYTES), null)
  }
  assert.ok(galleryFileError('image/jpeg', MAX_GALLERY_FILE_BYTES + 1))
  assert.ok(galleryFileError('image/jpeg', 0))
  assert.ok(galleryFileError('image/jpeg', NaN))
  assert.ok(galleryFileError('image/jpeg', 1.5))
  assert.ok(galleryFileError('image/gif', 100))
  assert.ok(galleryFileError('application/pdf', 100))
  assert.ok(galleryFileError('__proto__', 100))
})

test('rejects caller-controlled paths and invalid identifiers', () => {
  assert.equal(parseGalleryUploadDescriptor({ id: '../private', mimeType: 'image/jpeg', size: 20 }), null)
  assert.equal(parseGalleryUploadDescriptor({ id, mimeType: 'image/jpeg', size: '20' }), null)
  assert.equal(parseGalleryUploadDescriptor(null), null)
  assert.equal(parseGalleryUploadDescriptor({ id, mimeType: 'image/svg+xml', size: 20 }), null)
})

test('uses a stable authenticated-user storage path for retries', () => {
  const file = parseGalleryUploadDescriptor({ id: id.toUpperCase(), mimeType: 'image/jpeg', size: 20 })
  assert.ok(file)
  assert.equal(file.id, id)
  assert.equal(galleryBulkStoragePath('user-one', file), 'gallery/bulk/user-one/' + id + '.jpg')
  assert.notEqual(galleryBulkStoragePath('user-one', file), galleryBulkStoragePath('user-two', file))
})

test('converts filenames to editable titles and caps title length', () => {
  assert.equal(defaultGalleryTitle('award_night-2021.jpg'), 'award night 2021')
  assert.equal(defaultGalleryTitle('.jpeg'), 'Gallery image')
  assert.equal(defaultGalleryTitle('a'.repeat(400) + '.png').length, MAX_GALLERY_TITLE_LENGTH)
})

test('deduplicates albums by trimmed name, type and year', () => {
  const albums = getGalleryAlbumOptions([
    { album_name: ' Awards ', album_kind: 'event', activity_year: 2021 },
    { album_name: 'awards', album_kind: 'event', activity_year: 2021 },
    { album_name: 'Awards', album_kind: 'programme', activity_year: 2021 },
    { album_name: 'Awards', album_kind: 'event', activity_year: 2025 },
    { album_name: null, album_kind: 'other', activity_year: null },
    { album_name: null, album_kind: 'event', activity_year: 2021 },
  ])
  assert.equal(albums.length, 4)
  assert.equal(albums[0].activity_year, 2025)
  assert.equal(new Set(albums.map((album) => album.key)).size, albums.length)
})
