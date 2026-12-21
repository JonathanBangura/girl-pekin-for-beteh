# Gallery enhancements — task 7.08

## Included

- Desktop and mobile Gallery navigation.
- Homepage highlights automatically show up to six published photos. Featured photos are prioritised when metadata is available; remaining slots are filled by most recently published photos.
- Public gallery grouped by album name, type and activity year, with an album filter and a full-image keyboard-accessible modal.
- Admin thumbnails, public gallery link, album/year fields, and a homepage featured checkbox.
- Existing gallery records remain visible as unclassified highlights until administrators edit their metadata. No dates or album names are guessed.
- Server actions retain the existing content-management permission and audit logging; edits obtain the current image URL from the database instead of trusting a hidden input.

## Safe release order

1. Work on a separate Git branch and run the tests and build below. Review the preview with the existing schema. With the old schema, homepage and gallery remain usable, and gallery create/edit controls remain available without the new metadata fields.
2. Before touching production, create and verify a database and Storage backup.
3. Verify the migration filename does not collide with another numbered migration in your checkout. Apply `supabase/migrations/0031_gallery_enhancements.sql` to staging only. It adds four columns, checks and an index; it leaves existing records and access policies intact.
4. Test the full workflow below against staging. Confirm public RLS still limits rows to published content, and test with an admin and an ordinary user.
5. Once staging and recovery checks pass, apply the reviewed migration to production and deploy the tested code. Do not replay old migration files or run the migration twice. If the UI still reports metadata unavailable, inspect the database/API schema cache before retrying.

## Run tests locally

```sh
node --test tests/gallery.test.mts
pnpm install --frozen-lockfile
pnpm build
```

Use Node 22.18+ or Node 24 for native TypeScript test execution, and your project's normal pnpm version. Existing application environment variables must be configured for a full build/preview.

## Acceptance checklist

- [ ] Existing published 2021 photograph is present in /gallery and on the homepage (when in the six-image selection).
- [ ] Gallery appears in desktop navigation and in collapsed menus, with no horizontal overflow.
- [ ] Unpublished or archived images are not rendered publicly.
- [ ] The image viewer opens, shows uncropped media, supports next/previous and Escape, and returns keyboard focus after closing.
- [ ] With the old schema, administrators can still upload and edit gallery items without needing album or feature fields.
- [ ] After migration, a content manager can assign album name, type and activity year; identical labels/types/years group together and year-only records receive a year heading.
- [ ] Marking an image featured puts it ahead of unfeatured images on the homepage while draft/archived records remain hidden.
- [ ] Existing published image can be edited without replacing the file; upload failure is handled safely.
- [ ] Anonymous/non-content-manager users cannot modify gallery records.
- [ ] Homepage and gallery update when an image is published, featured, archived or edited.

The repository already revalidates homepage/gallery paths on successful CMS saves. No payment, vote or ticket code changes are included.
