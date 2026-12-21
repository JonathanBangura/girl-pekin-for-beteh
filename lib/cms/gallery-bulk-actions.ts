'use server'

import { revalidatePath } from 'next/cache'
import { requireContentManager } from '@/lib/cms/data'
import { createAdminClient } from '@/lib/supabase/admin'
import { readGalleryMetadata } from '@/lib/public/gallery'
import {
  galleryBulkStoragePath,
  galleryFileError,
  MAX_GALLERY_CAPTION_LENGTH,
  MAX_GALLERY_TITLE_LENGTH,
  parseGalleryUploadDescriptor,
  type GalleryUploadDescriptor,
} from '@/lib/cms/gallery-bulk'

const BUCKET = 'public-site-media'

type Failure = { ok: false; message: string }
type PrepareResult =
  | Failure
  | { ok: true; stage: 'saved' }
  | { ok: true; stage: 'uploaded' }
  | { ok: true; stage: 'upload'; path: string; token: string }
type FinishResult = Failure | { ok: true }

function fail(message: string): Failure {
  return { ok: false, message }
}

async function findRecord(admin: ReturnType<typeof createAdminClient>, id: string) {
  return admin.from('gallery_items').select('id,created_by,image_url').eq('id', id).maybeSingle()
}

// The prefix is constructed from the authenticated user and a validated UUID.
// Never accept a caller-supplied storage URL or arbitrary object path.
async function findObject(admin: ReturnType<typeof createAdminClient>, path: string) {
  const slash = path.lastIndexOf('/')
  const filename = path.slice(slash + 1)
  const result = await admin.storage.from(BUCKET).list(path.slice(0, slash), {
    limit: 10,
    search: filename,
  })
  if (result.error) return { error: result.error, object: null }
  return { error: null, object: result.data?.find((item) => item.name === filename) ?? null }
}

function objectMatches(
  object: { metadata?: Record<string, unknown> | null },
  file: GalleryUploadDescriptor,
) {
  const size = Number(object.metadata?.size)
  const mime = object.metadata?.mimetype ?? object.metadata?.contentType ?? object.metadata?.content_type
  return size === file.size && mime === file.mimeType && !galleryFileError(mime, size)
}

async function hasGalleryMetadata(admin: ReturnType<typeof createAdminClient>) {
  const { error } = await admin.from('gallery_items')
    .select('album_name,album_kind,activity_year,is_featured').limit(0)
  return !error
}

export async function prepareBulkGalleryUpload(
  input: unknown,
  useMetadata: boolean,
): Promise<PrepareResult> {
  const { userId } = await requireContentManager()
  const file = parseGalleryUploadDescriptor(input)
  if (!file) return fail('Invalid image details.')
  const admin = createAdminClient()
  const path = galleryBulkStoragePath(userId, file)
  const imageUrl = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl

  const existing = await findRecord(admin, file.id)
  if (existing.error) {
    console.error('bulk gallery lookup', existing.error)
    return fail('Unable to check this image. Please retry.')
  }
  if (existing.data) {
    return existing.data.created_by === userId && existing.data.image_url === imageUrl
      ? { ok: true, stage: 'saved' }
      : fail('The upload identifier is already in use.')
  }

  if (useMetadata && !await hasGalleryMetadata(admin)) {
    return fail('Album management is not available yet. Check the gallery database migration.')
  }

  const stored = await findObject(admin, path)
  if (stored.error) {
    console.error('bulk gallery storage lookup', stored.error)
    return fail('Unable to check storage. Please retry.')
  }
  if (stored.object) {
    return objectMatches(stored.object, file)
      ? { ok: true, stage: 'uploaded' }
      : fail('A different file is already stored under this upload identifier.')
  }

  // The server signs just one object, with overwrite disabled. File bytes go
  // directly from the browser to Storage, not through a Next.js server action.
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path)
  if (error || !data?.token) {
    console.error('bulk gallery signed upload', error)
    return fail('Could not prepare the upload. Please retry.')
  }

  return { ok: true, stage: 'upload', path, token: data.token }
}

export async function finishBulkGalleryUpload(
  input: unknown,
  formData: FormData,
): Promise<FinishResult> {
  const { userId } = await requireContentManager()
  const file = parseGalleryUploadDescriptor(input)
  if (!file) return fail('Invalid image details.')

  const title = String(formData.get('title') ?? '').trim()
  const caption = String(formData.get('caption') ?? '').trim()
  const status = String(formData.get('status') ?? '')
  const rawSortOrder = String(formData.get('sort_order') ?? '')
  const sortOrder = Number(rawSortOrder)
  const metadataSubmitted = formData.has('album_kind')
  const metadata = readGalleryMetadata(formData)

  if (
    !title || title.length > MAX_GALLERY_TITLE_LENGTH ||
    caption.length > MAX_GALLERY_CAPTION_LENGTH ||
    !['draft', 'published'].includes(status) ||
    !/^-?\d+$/.test(rawSortOrder) ||
    !Number.isInteger(sortOrder) || sortOrder < -2147483648 || sortOrder > 2147483647 ||
    !metadata
  ) return fail('Check the title, caption, album, status and sort order.')

  const admin = createAdminClient()
  const path = galleryBulkStoragePath(userId, file)
  const imageUrl = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  const existing = await findRecord(admin, file.id)
  if (existing.error) {
    console.error('bulk gallery finalize lookup', existing.error)
    return fail('Unable to check this image. Please retry.')
  }
  if (existing.data) {
    return existing.data.created_by === userId && existing.data.image_url === imageUrl
      ? { ok: true }
      : fail('The upload identifier is already in use.')
  }

  if (metadataSubmitted && !await hasGalleryMetadata(admin)) {
    return fail('Album management is not available yet. Check the gallery database migration.')
  }

  // Check the stored object before inserting its public gallery record.
  // Bucket-level size and MIME rules also apply to the signed upload.
  const stored = await findObject(admin, path)
  if (stored.error || !stored.object || !objectMatches(stored.object, file)) {
    if (stored.error) console.error('bulk gallery object verification', stored.error)
    return fail('The uploaded image could not be verified. Please retry.')
  }

  const payload = {
    id: file.id,
    title,
    caption: caption || null,
    status,
    sort_order: sortOrder,
    image_url: imageUrl,
    published_at: status === 'published' ? new Date().toISOString() : null,
    created_by: userId,
    updated_by: userId,
    ...(metadataSubmitted ? metadata : {}),
  }
  const { data, error } = await admin.from('gallery_items').insert(payload).select('*').single()
  if (error || !data) {
    // A lost response or repeated finalize request must not create duplicates.
    if (error?.code === '23505') {
      const retry = await findRecord(admin, file.id)
      if (!retry.error && retry.data?.created_by === userId && retry.data.image_url === imageUrl) {
        return { ok: true }
      }
    }
    console.error('bulk gallery insert', error)
    return fail('Image uploaded but could not be saved in the gallery. Please retry.')
  }

  const audit = await admin.from('audit_logs').insert({
    actor_user_id: userId,
    action: 'gallery_item_created',
    entity_type: 'gallery_item',
    entity_id: data.id,
    old_data: null,
    new_data: data,
    metadata: { source: 'bulk_gallery_upload' },
  })
  if (audit.error) console.error('bulk gallery audit', audit.error)

  revalidatePath('/')
  revalidatePath('/gallery')
  revalidatePath('/admin/content')
  return { ok: true }
}
