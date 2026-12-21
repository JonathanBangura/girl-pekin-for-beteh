# Event and award flyer management

## Installation

The eight runtime files in this package are complete GitHub file contents, not a patch. They are based on the current repository code, including the existing bulk-gallery uploader.

Create:
1. `lib/admin/event-flyer.ts`
2. `lib/admin/event-flyer-actions.ts`
3. `components/portal/event-flyer-manager.tsx`

Replace:
4. `lib/admin/event-actions.ts`
5. `styles/cms.css`
6. `components/public/live-awards.tsx`
7. `components/ticketing/live-ticketing.tsx`
8. `components/portal/event-management-live.tsx`

Optional: add `tests/event-flyer.test.mts` and this document.

Prefer one commit on a preview branch. When manually editing GitHub's production branch, follow the order above; this installs dependencies before the event management page imports them. Verify that Vercel finishes the build after all files are in place.

No SQL migration, new database column, new storage bucket or dependency is needed. The update reuses the existing `events.cover_image_url`, `public-site-media` bucket and the image validation helper `lib/cms/gallery-bulk.ts` already in the repository. The bucket currently limits individual images to 5 MiB and permits JPG, PNG and WebP.

## Change the 2026 award flyer

1. Go to Admin > Events.
2. Find the existing 2026 ceremony event linked to the award edition (slug `50misa-2026`).
3. In its Manage column, open **Manage flyer**.
4. Select the corrected image from your computer. Check the unsaved preview.
5. Click **Upload & save flyer**. Wait for the success message.
6. Verify the home, awards index, award detail and event pages. Public pages use the event's saved cover URL. No separate homepage publication is needed.
7. To enter a URL instead, open **Use a public image URL instead**. An HTTPS public URL is recommended.
8. To remove the flyer, select **Remove flyer** and confirm. The old hardcoded 2026 flyer is no longer used automatically; a placeholder appears when there is no cover.

The event's public status, award linkage, ticket settings, dates, prices and other fields are not changed by flyer management. For a new award edition, create or link the ceremony event as usual, then manage the flyer on that event. Only the current publicly visible award is featured on the homepage.

## Security and behavior

- Each upload and save action checks the existing `events.manage` permission for the specific event.
- Files upload directly to the existing Supabase public media bucket with a signed upload URL. Only the small descriptor and URL are sent to server actions; the service key remains server-only.
- The stored object is verified before the event's flyer URL is saved. A stable upload identifier allows a retry after a partial failure.
- Saving checks the current flyer URL to avoid silently overwriting another admin's change. Events and awards are revalidated along with the homepage.
- Existing uploaded images are retained for rollback; removing or replacing a flyer only changes the URL in the event record. Files in the public media bucket remain accessible by their direct URL; do not upload confidential imagery.
- The fallback 2026 asset still exists in the repository but is no longer used by the main public award and event detail components. Upload the corrected flyer after deploying; if no cover is set, the placeholder will appear.
- The artwork uses contained sizing (not cropped). Depending on portrait/landscape proportions, there may be empty space around the image.

## Verify

Run `node --test tests/event-flyer.test.mts` (Node 22.18+), then run the normal Vercel production build.

In a preview/test environment:
- Select a JPG, PNG or WebP. Check preview, upload, success and the homepage/awards/event pages.
- Replace it with another image of a different aspect ratio and verify the entire flyer is visible.
- Remove the flyer, verify the placeholder instead of the 2026 asset, then upload the correct flyer again.
- Check rejection for unsupported and oversized files.
- Verify an ordinary user cannot upload, change or remove an event flyer, and a scoped event manager cannot modify an event outside their scope.
- Verify modifying other event settings does not erase the saved flyer.
- Confirm ticket prices, event dates, event visibility and voting settings remain unchanged.
