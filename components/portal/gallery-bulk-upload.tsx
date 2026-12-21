'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createPublicClient } from '@/lib/supabase/public'
import {
  finishBulkGalleryUpload,
  prepareBulkGalleryUpload,
} from '@/lib/cms/gallery-bulk-actions'
import {
  defaultGalleryTitle,
  galleryFileError,
  MAX_GALLERY_BATCH_FILES,
  MAX_GALLERY_CAPTION_LENGTH,
  MAX_GALLERY_TITLE_LENGTH,
  parseGalleryUploadDescriptor,
  type GalleryAlbumOption,
  type GalleryUploadDescriptor,
} from '@/lib/cms/gallery-bulk'
import { readGalleryMetadata, type GalleryAlbumKind } from '@/lib/public/gallery'

type QueueItem = {
  descriptor: GalleryUploadDescriptor
  file: File
  title: string
  state: 'pending' | 'uploading' | 'saved' | 'failed'
  message?: string
}

function fileKey(file: File) {
  return JSON.stringify([file.name, file.size, file.lastModified])
}

function albumLabel(album: GalleryAlbumOption) {
  return [
    album.album_name || 'Unnamed album',
    album.activity_year,
    album.album_kind === 'event' ? 'Event' :
      album.album_kind === 'programme' ? 'Programme' : 'Other highlights',
  ].filter(Boolean).join(' · ')
}

export function GalleryBulkUpload({
  metadataAvailable,
  albums,
}: {
  metadataAvailable: boolean
  albums: GalleryAlbumOption[]
}) {
  const router = useRouter()
  const [items, setItems] = useState<QueueItem[]>([])
  const [selection, setSelection] = useState('')
  const [albumName, setAlbumName] = useState('')
  const [albumKind, setAlbumKind] = useState<GalleryAlbumKind>('other')
  const [year, setYear] = useState('')
  const [featured, setFeatured] = useState(false)
  const [caption, setCaption] = useState('')
  const [status, setStatus] = useState('draft')
  const [sortOrder, setSortOrder] = useState('0')
  const [started, setStarted] = useState(false)
  const [running, setRunning] = useState(false)
  const [notice, setNotice] = useState('')
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const busy = useRef(false)

  const savedCount = items.filter((item) => item.state === 'saved').length
  const failedCount = items.filter((item) => item.state === 'failed').length

  function selectAlbum(key: string) {
    setSelection(key)
    const album = albums.find((option) => option.key === key)
    if (album) {
      setAlbumName(album.album_name ?? '')
      setAlbumKind(album.album_kind)
      setYear(album.activity_year?.toString() ?? '')
    } else {
      setAlbumName('')
      setAlbumKind('other')
      setYear('')
    }
  }

  function addFiles(files: FileList | null) {
    if (!files || started || busy.current) return
    const seen = new Set(items.map((item) => fileKey(item.file)))
    const next: QueueItem[] = []
    const errors: string[] = []

    for (const file of Array.from(files)) {
      const error = galleryFileError(file.type, file.size)
      if (error) {
        errors.push(file.name + ': ' + error)
        continue
      }
      if (seen.has(fileKey(file))) continue
      if (items.length + next.length >= MAX_GALLERY_BATCH_FILES) {
        errors.push('Only ' + MAX_GALLERY_BATCH_FILES + ' images can be queued per batch. Upload these first, then start another batch.')
        break
      }
      const descriptor = parseGalleryUploadDescriptor({
        id: crypto.randomUUID(),
        mimeType: file.type,
        size: file.size,
      })
      if (!descriptor) {
        errors.push(file.name + ': Invalid image details.')
        continue
      }
      seen.add(fileKey(file))
      next.push({ descriptor, file, title: defaultGalleryTitle(file.name), state: 'pending' })
    }
    setItems((previous) => [...previous, ...next])
    setFileErrors(errors)
    setNotice('')
  }

  function updateItem(id: string, update: Partial<QueueItem>) {
    setItems((previous) => previous.map((item) =>
      item.descriptor.id === id ? { ...item, ...update } : item,
    ))
  }

  function resetBatch() {
    if (busy.current) return
    if (failedCount && !window.confirm('Some photos have not been saved. Discard this upload queue?')) return
    setItems([])
    setStarted(false)
    setNotice('')
    setFileErrors([])
  }

  async function uploadBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || items.length === 0 || savedCount === items.length) return
    const firstOrder = Number(sortOrder)
    if (!/^-?\d+$/.test(sortOrder) || !Number.isInteger(firstOrder) ||
        firstOrder < -2147483648 || firstOrder + items.length - 1 > 2147483647) {
      setNotice('Enter a valid whole-number starting sort order.')
      return
    }
    if (items.some((item) => item.state !== 'saved' && !item.title.trim())) {
      setNotice('Every image needs a title.')
      return
    }

    // Only small text metadata is sent to the server. Never append a File.
    const shared = new FormData()
    shared.set('caption', caption)
    shared.set('status', status)
    if (metadataAvailable) {
      shared.set('album_name', albumName)
      shared.set('album_kind', albumKind)
      shared.set('activity_year', year)
      if (featured) shared.set('is_featured', 'on')
      if (!readGalleryMetadata(shared)) {
        setNotice('Check the album name, type and activity year.')
        return
      }
    }

    busy.current = true
    setStarted(true)
    setRunning(true)
    setNotice('')
    let saved = savedCount
    let failed = 0

    try {
      const storage = createPublicClient().storage.from('public-site-media')
      for (const [index, item] of items.entries()) {
        if (item.state === 'saved') continue
        const { descriptor } = item
        updateItem(descriptor.id, { state: 'uploading', message: 'Preparing upload…' })
        try {
          const preparation = await prepareBulkGalleryUpload(descriptor, metadataAvailable)
          if (!preparation.ok) throw new Error(preparation.message)
          if (preparation.stage !== 'saved') {
            if (preparation.stage === 'upload') {
              updateItem(descriptor.id, { message: 'Uploading image…' })
              const { error } = await storage.uploadToSignedUrl(
                preparation.path,
                preparation.token,
                item.file,
                { contentType: descriptor.mimeType },
              )
              if (error) {
                // If the upload response was lost but Storage received it,
                // Retry will detect the existing file instead of replacing it.
                throw new Error('Upload did not complete. Retry this image.')
              }
            }
            updateItem(descriptor.id, { message: 'Saving gallery record…' })
            const form = new FormData()
            shared.forEach((value, key) => form.set(key, value))
            form.set('title', item.title.trim())
            form.set('sort_order', String(firstOrder + index))
            const result = await finishBulkGalleryUpload(descriptor, form)
            if (!result.ok) throw new Error(result.message)
          }
          updateItem(descriptor.id, { state: 'saved', message: undefined })
          saved++
        } catch (error) {
          failed++
          updateItem(descriptor.id, {
            state: 'failed',
            message: error instanceof Error ? error.message : 'Image could not be saved. Please retry.',
          })
        }
      }
      setNotice(failed
        ? saved + ' saved. ' + failed + ' failed. Retry the remaining images.'
        : saved + ' images saved successfully. ' +
          (status === 'published' ? 'View them in the public gallery.' : 'They are saved as drafts.'))
    } catch {
      setNotice('Could not start uploading. Check your connection and retry.')
    } finally {
      busy.current = false
      setRunning(false)
      router.refresh()
    }
  }

  return (
    <form className="live-admin-form mobile-admin-form gallery-bulk-form" onSubmit={uploadBatch}>
      <p className="full gallery-admin-note">
        Select up to {MAX_GALLERY_BATCH_FILES} photos at once. Each photo must be JPEG, PNG or WebP and no larger than 5 MB.
        All photos share the selected album and publication settings.
      </p>
      {metadataAvailable ? (
        <>
          <label className="full">
            Choose album
            <select value={selection} disabled={started} onChange={(event) => selectAlbum(event.target.value)}>
              <option value="">New album / unassigned</option>
              {albums.map((album) => <option key={album.key} value={album.key}>{albumLabel(album)}</option>)}
            </select>
          </label>
          <label>
            Album / event / programme name
            <input maxLength={120} value={albumName} disabled={started} onChange={(event) => {
              setAlbumName(event.target.value)
              setSelection('')
            }} placeholder="e.g. Most Influential Students’ Award" />
          </label>
          <label>
            Album type
            <select value={albumKind} disabled={started} onChange={(event) => {
              setAlbumKind(event.target.value as GalleryAlbumKind)
              setSelection('')
            }}>
              <option value="event">Event</option>
              <option value="programme">Programme</option>
              <option value="other">Other highlights</option>
            </select>
          </label>
          <label>
            Activity year
            <input type="number" min={1900} max={2200} step={1} value={year} disabled={started} onChange={(event) => {
              setYear(event.target.value)
              setSelection('')
            }} placeholder="e.g. 2021" />
          </label>
          <label className="gallery-feature-toggle">
            <input type="checkbox" checked={featured} disabled={started} onChange={(event) => setFeatured(event.target.checked)} />
            <span>Feature these images on the homepage when published</span>
          </label>
        </>
      ) : (
        <p className="full gallery-admin-note">Album controls require the existing gallery database migration. You can still upload multiple ungrouped photos.</p>
      )}
      <label>
        Status for all photos
        <select value={status} disabled={started} onChange={(event) => setStatus(event.target.value)}>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </select>
      </label>
      <label>
        Starting sort order
        <input type="number" step={1} value={sortOrder} disabled={started} onChange={(event) => setSortOrder(event.target.value)} required />
      </label>
      <label className="full">
        Shared caption (optional)
        <textarea rows={3} maxLength={MAX_GALLERY_CAPTION_LENGTH} value={caption} disabled={started} onChange={(event) => setCaption(event.target.value)} />
      </label>
      <label className="full gallery-bulk-file-picker">
        Select images (multiple)
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={started}
          onChange={(event) => {
            addFiles(event.currentTarget.files)
            event.currentTarget.value = ''
          }} />
      </label>
      {fileErrors.length > 0 && <ul className="full gallery-bulk-errors" role="alert">
        {fileErrors.map((error, index) => <li key={index}>{error}</li>)}
      </ul>}
      {items.length > 0 && (
        <div className="full gallery-bulk-queue">
          <div className="gallery-bulk-progress">
            <strong>{items.length} selected · {savedCount} saved{failedCount ? ' · ' + failedCount + ' failed' : ''}</strong>
            <progress aria-label="Images saved" value={savedCount} max={items.length} />
          </div>
          {items.map((item) => (
            <div className="gallery-bulk-item" key={item.descriptor.id}>
              <div className="gallery-bulk-item-file">
                <strong title={item.file.name}>{item.file.name}</strong>
                <small>{(item.file.size / (1024 * 1024)).toFixed(2)} MB</small>
                <label>
                  Image title
                  <input maxLength={MAX_GALLERY_TITLE_LENGTH} required value={item.title}
                    disabled={running || item.state === 'saved'}
                    onChange={(event) => updateItem(item.descriptor.id, { title: event.target.value })} />
                </label>
              </div>
              <div className="gallery-bulk-item-status">
                <span className={'gallery-bulk-status ' + item.state}>
                  {item.state === 'saved' ? 'Saved' : item.state === 'failed' ? 'Failed' : item.state === 'uploading' ? 'Uploading' : 'Ready'}
                </span>
                {item.message && <small>{item.message}</small>}
                {!started && <button type="button" className="button secondary compact"
                  onClick={() => setItems((previous) => previous.filter((photo) => photo.descriptor.id !== item.descriptor.id))}>
                  Remove
                </button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {notice && <p className="full gallery-bulk-notice" role="status">{notice}</p>}
      <div className="full gallery-bulk-controls">
        <button className="button" type="submit" disabled={running || !items.length || savedCount === items.length}>
          {running ? 'Uploading photos…' : started ? 'Retry remaining images' : 'Upload all images'}
        </button>
        {items.length > 0 && <button className="button secondary" type="button" disabled={running} onClick={resetBatch}>
          {started ? 'Start a new batch' : 'Clear selection'}
        </button>}
      </div>
      {started && savedCount < items.length && !running &&
        <p className="full gallery-admin-note">Keep this page open to retry unsaved images. Saved images will not be duplicated.</p>}
    </form>
  )
}
