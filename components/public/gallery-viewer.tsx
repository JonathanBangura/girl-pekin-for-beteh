'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  galleryAlbumLabel,
  groupGalleryItems,
  type PublicGalleryItem,
} from '@/lib/public/gallery'

export function GalleryViewer({
  items,
  grouped = true,
}: {
  items: PublicGalleryItem[]
  grouped?: boolean
}) {
  const groups = useMemo(() => groupGalleryItems(items), [items])
  const [album, setAlbum] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const activeAlbum = groups.some((group) => group.id === album) ? album : ''
  const visibleGroups = activeAlbum
    ? groups.filter((group) => group.id === activeAlbum)
    : groups
  const visibleItems = grouped
    ? visibleGroups.flatMap((group) => group.items)
    : items
  const activeIndex = visibleItems.findIndex((item) => item.id === activeId)
  const activeItem = activeIndex === -1 ? null : visibleItems[activeIndex]
  const isOpen = activeItem !== null

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isOpen && !dialog.open) dialog.showModal()
    if (!isOpen && dialog.open) dialog.close()
  }, [isOpen])

  function closeViewer() {
    setActiveId(null)
    dialogRef.current?.close()
  }

  function move(delta: number) {
    const next = visibleItems[activeIndex + delta]
    if (next) setActiveId(next.id)
  }

  function grid(entries: PublicGalleryItem[]) {
    return (
      <div className="cms-gallery-grid gallery-enhanced-grid">
        {entries.map((item) => (
          <figure key={item.id}>
            <button
              type="button"
              className="gallery-image-button"
              aria-label={`Enlarge ${item.title}`}
              onClick={(event) => {
                openerRef.current = event.currentTarget
                setActiveId(item.id)
              }}
            >
              <img src={item.image_url} alt={item.title} loading="lazy" decoding="async" />
              <span className="gallery-enlarge-label" aria-hidden="true">View photo ↗</span>
            </button>
            <figcaption>
              <strong>{item.title}</strong>
              {!grouped && (item.album_name || item.activity_year) ? (
                <span>{galleryAlbumLabel(item)}</span>
              ) : null}
              {item.caption ? <span>{item.caption}</span> : null}
            </figcaption>
          </figure>
        ))}
      </div>
    )
  }

  return (
    <>
      {grouped && groups.length > 1 ? (
        <div className="gallery-filter">
          <label htmlFor="gallery-album">Browse albums</label>
          <select id="gallery-album" value={activeAlbum} onChange={(event) => setAlbum(event.target.value)}>
            <option value="">All albums</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.label}{group.kind !== 'other' && group.items[0].album_name ? ` (${group.kind})` : ''} ({group.items.length})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {grouped ? visibleGroups.map((group) => (
        <section className="gallery-album" key={group.id}>
          <div className="gallery-album-heading">
            <h2>{group.label}</h2>
            <span>{group.items.length} {group.items.length === 1 ? 'photo' : 'photos'}</span>
          </div>
          {grid(group.items)}
        </section>
      )) : grid(items)}

      <dialog
        ref={dialogRef}
        className="gallery-lightbox"
        aria-label={activeItem ? `Photo: ${activeItem.title}` : 'Gallery photo'}
        onClose={() => {
          setActiveId(null)
          openerRef.current?.focus()
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            move(-1)
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault()
            move(1)
          }
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeViewer()
        }}
      >
        {activeItem ? (
          <article className="gallery-lightbox-content">
            <div className="gallery-lightbox-bar">
              <span aria-live="polite">{activeIndex + 1} / {visibleItems.length}</span>
              <button type="button" className="gallery-lightbox-button" onClick={closeViewer} autoFocus>
                Close <span aria-hidden="true">×</span>
              </button>
            </div>
            <img src={activeItem.image_url} alt={activeItem.title} />
            <div className="gallery-lightbox-footer">
              <div>
                <h2>{activeItem.title}</h2>
                {activeItem.caption ? <p>{activeItem.caption}</p> : null}
              </div>
              <div className="gallery-lightbox-controls">
                <button type="button" className="gallery-lightbox-button" onClick={() => move(-1)} disabled={activeIndex <= 0}>← Previous</button>
                <button type="button" className="gallery-lightbox-button" onClick={() => move(1)} disabled={activeIndex >= visibleItems.length - 1}>Next →</button>
              </div>
            </div>
          </article>
        ) : null}
      </dialog>
    </>
  )
}
