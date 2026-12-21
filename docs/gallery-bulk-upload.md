# Bulk gallery image uploads

## Install from GitHub

Create these new files:
- `lib/cms/gallery-bulk.ts`
- `lib/cms/gallery-bulk-actions.ts`
- `components/portal/gallery-bulk-upload.tsx`

Replace the complete contents of:
- `components/portal/cms-management.tsx`
- `styles/cms.css`

Optional: add `tests/gallery-bulk.test.mts` and this documentation.

Commit all five runtime files together, preferably on a branch with a Vercel preview before merging into production. If editing the production branch one file at a time, create the helper first, then actions, then component, then CSS, and replace the management file last.

No additional migration is needed. The existing `0031_gallery_enhancements.sql` migration must already be applied to use album name, type, year and homepage featuring. Without that migration, the uploader still works for ungrouped photos.

## Use

1. Open Admin > Content > Upload Multiple Gallery Images.
2. Choose an existing album, or enter a new album name, type and year.
3. Choose Draft or Published. Set an optional shared caption, sort order and homepage feature preference.
4. Select multiple JPEG, PNG or WebP images from the device. The batch limit is 50 photos; the bucket limit is 5 MiB per image. Select additional files before beginning if needed.
5. Review or edit each image title, or remove unwanted photos.
6. Select Upload all images. Keep the page open. Each image is sent directly to the existing Supabase Storage bucket through a server-issued signed URL, then its gallery record is created.
7. Wait for the result. If an item fails, choose Retry remaining images. Saved records are skipped; stable upload identifiers also prevent duplicate records on retry.
8. Open View public gallery to confirm published images appear in the correct album. Draft photos do not appear on the public gallery. As with the existing single-photo uploader, the stored image itself is in a public bucket and is accessible by its direct URL; do not use this uploader for confidential photos.
9. Start a new batch to upload additional images. Settings are retained and may be edited before starting the new batch.

## Test before deploying

Run `node --test tests/gallery-bulk.test.mts` using Node 22.18+ (native TypeScript stripping), and your repository's normal lint/type-check/build commands.

In a preview or authorized test environment verify:
- Existing single-image form still works.
- Select 3 photos, create an album, save as draft, then publish using existing gallery editing controls.
- Upload 3 published photos to that same existing album. Confirm all appear under the correct public grouping, titles are distinct and sort order increments.
- Select an unsupported file or a file larger than 5 MiB; it must be rejected before upload.
- Interrupt a photo upload; reconnect and retry without creating duplicate records.
- Confirm a user without content.manage permission cannot prepare or finalize uploads.
- Confirm the mobile uploader and public gallery layout remain usable.

Retry state is held in the current browser tab. Reloading or navigating away loses the queue. A file that reached Storage but was never finalized can remain an unreferenced object; no automatic deletion is performed. Review such objects manually rather than deleting any existing media indiscriminately.
