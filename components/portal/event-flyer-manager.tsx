'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createPublicClient } from '@/lib/supabase/public'
import { galleryFileError, parseGalleryUploadDescriptor, type GalleryUploadDescriptor } from '@/lib/cms/gallery-bulk'
import { EVENT_FLYER_BUCKET, normalizeEventFlyerUrl } from '@/lib/admin/event-flyer'
import {
  prepareEventFlyerUpload,
  saveUploadedEventFlyer,
  updateEventFlyerUrl,
} from '@/lib/admin/event-flyer-actions'

type SelectedFlyer = { file: File; descriptor: GalleryUploadDescriptor }

export function EventFlyerManager({
  eventId,
  currentUrl,
  awardLinked,
}: {
  eventId: string
  currentUrl: string | null
  awardLinked: boolean
}) {
  const router = useRouter()
  const [savedUrl, setSavedUrl] = useState(currentUrl)
  const [urlInput, setUrlInput] = useState(currentUrl ?? '')
  const [selected, setSelected] = useState<SelectedFlyer | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const lock = useRef(false)

  // Refreshes from the server should reflect external changes. Keep a queued
  // local image until the administrator saves it or cancels the selection.
  useEffect(() => {
    setSavedUrl(currentUrl)
    setUrlInput(currentUrl ?? '')
  }, [currentUrl])

  useEffect(() => {
    if (!selected) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(selected.file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [selected])

  function show(text: string, error = false) {
    setMessage(text)
    setFailed(error)
  }

  function choose(file?: File) {
    if (!file || lock.current) return
    const error = galleryFileError(file.type, file.size)
    if (error) {
      setSelected(null)
      show(error, true)
      return
    }
    const descriptor = parseGalleryUploadDescriptor({
      id: crypto.randomUUID(),
      mimeType: file.type,
      size: file.size,
    })
    if (!descriptor) {
      setSelected(null)
      show('Invalid image details.', true)
      return
    }
    setSelected({ file, descriptor })
    show('')
  }

  function applySaved(url: string | null) {
    setSavedUrl(url)
    setUrlInput(url ?? '')
    setSelected(null)
    show(url ? 'Flyer saved successfully.' : 'Flyer removed successfully.')
    router.refresh()
  }

  async function upload() {
    if (!selected || lock.current) return
    lock.current = true
    setBusy(true)
    try {
      show('Preparing secure upload…')
      const prepared = await prepareEventFlyerUpload(eventId, selected.descriptor)
      if (!prepared.ok) throw new Error(prepared.message)
      if (prepared.stage === 'upload') {
        show('Uploading flyer…')
        const { error } = await createPublicClient().storage.from(EVENT_FLYER_BUCKET)
          .uploadToSignedUrl(prepared.path, prepared.token, selected.file, {
            contentType: selected.descriptor.mimeType,
          })
        if (error) throw new Error('Upload did not complete. Retry the same image.')
      }
      show('Saving flyer and refreshing public pages…')
      const result = await saveUploadedEventFlyer(eventId, savedUrl, selected.descriptor)
      if (!result.ok) throw new Error(result.message)
      applySaved(result.url)
    } catch (error) {
      show(error instanceof Error ? error.message : 'The upload failed. Please retry.', true)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function saveUrl(remove: boolean) {
    if (lock.current) return
    const next = remove ? null : normalizeEventFlyerUrl(urlInput)
    if (!remove && !next) {
      show('Enter a valid public HTTP or HTTPS image URL.', true)
      return
    }
    if (remove && !window.confirm('Remove this flyer from public pages? The stored image file will not be deleted.')) return

    lock.current = true
    setBusy(true)
    try {
      show(remove ? 'Removing flyer…' : 'Saving image URL…')
      const result = await updateEventFlyerUrl(eventId, savedUrl, next)
      if (!result.ok) throw new Error(result.message)
      applySaved(result.url)
    } catch (error) {
      show(error instanceof Error ? error.message : 'The flyer could not be saved. Please retry.', true)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <section className="event-flyer-manager" aria-label="Manage event flyer">
      <div>
        <h3>Event flyer</h3>
        <p className="gallery-admin-note">
          {awardLinked
            ? 'The linked ceremony flyer also appears on the award pages and on the homepage when this is the current award.'
            : 'Upload or replace the public event image.'}
        </p>
      </div>
      <div className="event-flyer-preview">
        {preview || savedUrl ? (
          <img src={preview || savedUrl || ''} alt={preview ? 'Selected flyer preview' : 'Current event flyer'} />
        ) : (
          <div className="event-flyer-empty">No flyer uploaded</div>
        )}
      </div>
      <small>{selected ? 'Preview of unsaved replacement' : savedUrl ? 'Current saved flyer' : 'Upload a flyer to display it publicly when this event is public.'}</small>
      <label className="event-flyer-field">
        Choose a flyer
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
          onChange={(event) => {
            choose(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          }} />
        <small>JPG, PNG or WebP · up to 5 MB</small>
      </label>
      {selected && <div className="event-flyer-buttons">
        <button type="button" className="button compact" disabled={busy} onClick={upload}>
          {busy ? 'Please wait…' : 'Upload & save flyer'}
        </button>
        <button type="button" className="button secondary compact" disabled={busy}
          onClick={() => { setSelected(null); show('') }}>Cancel selection</button>
      </div>}
      <details className="event-flyer-url">
        <summary>Use a public image URL instead</summary>
        <label className="event-flyer-field">
          Cover image URL
          <input type="url" value={urlInput} disabled={busy} onChange={(event) => setUrlInput(event.target.value)}
            placeholder="https://…" />
        </label>
        <button type="button" className="button secondary compact" disabled={busy || !urlInput.trim()} onClick={() => saveUrl(false)}>
          Save image URL
        </button>
      </details>
      {savedUrl && <div className="event-flyer-buttons">
        <a className="button secondary compact" href={savedUrl} target="_blank" rel="noopener noreferrer">Open current flyer</a>
        <button type="button" className="button secondary compact" disabled={busy} onClick={() => saveUrl(true)}>Remove flyer</button>
      </div>}
      {message && <p className={'live-form-message ' + (failed ? 'error' : 'success')}
        role={failed ? 'alert' : 'status'}>{message}</p>}
    </section>
  )
}
