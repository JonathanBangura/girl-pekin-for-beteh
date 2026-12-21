'use server'

import { revalidatePath } from 'next/cache'
import { requirePermission } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseGalleryUploadDescriptor } from '@/lib/cms/gallery-bulk'
import {
  EVENT_FLYER_BUCKET,
  eventFlyerPath,
  flyerUpdateDecision,
  isEventFlyerUuid,
  matchesEventFlyerObject,
  normalizeEventFlyerUrl,
} from '@/lib/admin/event-flyer'

type Failure = { ok: false; message: string }
type PrepareResult =
  | Failure
  | { ok: true; stage: 'uploaded' }
  | { ok: true; stage: 'upload'; path: string; token: string }
type SaveResult = Failure | { ok: true; url: string | null }

function fail(message: string): Failure {
  return { ok: false, message }
}

async function accessEvent(eventId: string) {
  // The permission must be checked against this exact event for every action.
  const { userId } = await requirePermission('events.manage', '/admin/events', 'event', eventId)
  const admin = createAdminClient()
  const { data, error } = await admin.from('events').select('*').eq('id', eventId).maybeSingle()
  if (error) console.error('event flyer lookup', error)
  return { admin, userId, event: error ? null : data }
}

async function findObject(admin: ReturnType<typeof createAdminClient>, path: string) {
  const slash = path.lastIndexOf('/')
  const name = path.slice(slash + 1)
  const { data, error } = await admin.storage.from(EVENT_FLYER_BUCKET).list(path.slice(0, slash), {
    limit: 10,
    search: name,
  })
  if (error) console.error('event flyer storage lookup', error)
  return { error, object: data?.find((item) => item.name === name) ?? null }
}

function refreshFlyerPages(slug: string) {
  revalidatePath('/admin/events')
  revalidatePath('/')
  revalidatePath('/awards')
  // The edition is accessible via both its event slug and permanent award slug.
  revalidatePath('/awards/[slug]', 'page')
  revalidatePath('/events')
  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${slug}/tickets`)
  revalidatePath(`/events/${slug}/register`)
}

async function saveCover(
  context: Awaited<ReturnType<typeof accessEvent>>,
  expected: string | null,
  next: string | null,
): Promise<SaveResult> {
  const { admin, userId, event } = context
  if (!event) return fail('This event could not be found.')
  const current = event.cover_image_url ?? null
  const decision = flyerUpdateDecision(current, expected, next)

  if (decision === 'conflict') {
    return fail('Another administrator changed this flyer. Refresh the page before making another change.')
  }

  if (decision === 'unchanged') {
    refreshFlyerPages(event.slug)
    return { ok: true, url: next }
  }

  // Compare and swap the single flyer field; do not overwrite event dates,
  // ticket settings, publication status or other changes by another manager.
  let query = admin.from('events').update({ cover_image_url: next }).eq('id', event.id)
  query = current === null ? query.is('cover_image_url', null) : query.eq('cover_image_url', current)
  const { data, error } = await query.select('*').maybeSingle()
  if (error) {
    console.error('event flyer save', error)
    return fail('The flyer could not be saved. Please retry.')
  }
  if (!data) return fail('The flyer changed while you were editing. Refresh the page and try again.')

  const audit = await admin.from('audit_logs').insert({
    actor_user_id: userId,
    action: 'event_updated',
    entity_type: 'event',
    entity_id: event.id,
    old_data: event,
    new_data: data,
    metadata: { source: 'event_flyer_manager' },
  })
  if (audit.error) console.error('event flyer audit', audit.error)

  refreshFlyerPages(event.slug)
  return { ok: true, url: data.cover_image_url ?? null }
}

export async function prepareEventFlyerUpload(eventId: string, input: unknown): Promise<PrepareResult> {
  const file = parseGalleryUploadDescriptor(input)
  if (!isEventFlyerUuid(eventId) || !file) return fail('Invalid event or image details.')
  const { admin, userId, event } = await accessEvent(eventId)
  if (!event) return fail('This event could not be found.')

  const path = eventFlyerPath(eventId, userId, file)
  const stored = await findObject(admin, path)
  if (stored.error) return fail('Unable to check storage. Please retry.')
  if (stored.object) {
    return matchesEventFlyerObject(stored.object.metadata, file)
      ? { ok: true, stage: 'uploaded' }
      : fail('A different file already uses this upload identifier. Select the file again.')
  }

  // The browser sends the image directly to Storage using a short-lived,
  // single-object signed upload token. No service key is sent to the browser.
  const { data, error } = await admin.storage.from(EVENT_FLYER_BUCKET).createSignedUploadUrl(path)
  if (error || !data?.token) {
    console.error('event flyer signed upload', error)
    return fail('Unable to prepare the upload. Please retry.')
  }
  return { ok: true, stage: 'upload', path, token: data.token }
}

export async function saveUploadedEventFlyer(
  eventId: string,
  expected: string | null,
  input: unknown,
): Promise<SaveResult> {
  const file = parseGalleryUploadDescriptor(input)
  if (!isEventFlyerUuid(eventId) || !file || (expected !== null && typeof expected !== 'string')) {
    return fail('Invalid event or image details.')
  }
  const context = await accessEvent(eventId)
  if (!context.event) return fail('This event could not be found.')

  const path = eventFlyerPath(eventId, context.userId, file)
  const stored = await findObject(context.admin, path)
  if (stored.error || !stored.object || !matchesEventFlyerObject(stored.object.metadata, file)) {
    return fail('The uploaded image could not be verified. Retry the upload.')
  }
  const url = context.admin.storage.from(EVENT_FLYER_BUCKET).getPublicUrl(path).data.publicUrl
  return saveCover(context, expected, url)
}

export async function updateEventFlyerUrl(
  eventId: string,
  expected: string | null,
  next: string | null,
): Promise<SaveResult> {
  if (!isEventFlyerUuid(eventId) || (expected !== null && typeof expected !== 'string')) {
    return fail('Invalid event details.')
  }
  const url = next === null ? null : normalizeEventFlyerUrl(next)
  if (next !== null && !url) return fail('Enter a valid public HTTP or HTTPS image URL.')
  const context = await accessEvent(eventId)
  return saveCover(context, expected, url)
}
