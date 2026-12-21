import { createPublicClient } from '@/lib/supabase/public'
import { getPublicAwardsIndex } from '@/lib/public/live-awards-data'
import type { PublicGalleryItem } from '@/lib/public/gallery'

export type SitePageKey = 'home' | 'about' | 'contact'

export async function getPublishedSitePage(
  pageKey: SitePageKey,
) {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('site_pages')
    .select(
      'id,page_key,eyebrow,title,summary,body,secondary_body,cta_label,cta_href,published_at',
    )
    .eq('page_key', pageKey)
    .maybeSingle()

  if (error) {
    console.error(`public site page ${pageKey}`, error)
  }

  return data ?? null
}

export async function getPublishedPrograms() {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('programs')
    .select(
      'id,slug,title,summary,body,cover_image_url,published_at,sort_order',
    )
    .order('sort_order', { ascending: true })
    .order('published_at', { ascending: false })

  if (error) {
    console.error('public programs', error)
  }

  return data ?? []
}

export async function getPublishedProgramBySlug(
  slug: string,
) {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('programs')
    .select(
      'id,slug,title,summary,body,cover_image_url,published_at,sort_order',
    )
    .eq('slug', slug)
    .maybeSingle()

  if (error) {
    console.error('public program detail', error)
  }

  return data ?? null
}

export async function getPublishedNews() {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('news_posts')
    .select(
      'id,slug,title,excerpt,body,cover_image_url,published_at,sort_order',
    )
    .order('sort_order', { ascending: true })
    .order('published_at', { ascending: false })

  if (error) {
    console.error('public news', error)
  }

  return data ?? []
}

export async function getPublishedNewsBySlug(
  slug: string,
) {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('news_posts')
    .select(
      'id,slug,title,excerpt,body,cover_image_url,published_at,sort_order',
    )
    .eq('slug', slug)
    .maybeSingle()

  if (error) {
    console.error('public news detail', error)
  }

  return data ?? null
}

export async function getPublishedGallery(
  { home = false }: { home?: boolean } = {},
): Promise<PublicGalleryItem[]> {
  const supabase = createPublicClient()
  const baseFields = 'id,title,caption,image_url,published_at,sort_order' as const

  const baseQuery = supabase
    .from('gallery_items')
    .select('id,title,caption,image_url,published_at,sort_order,album_name,album_kind,activity_year,is_featured')
    .eq('status', 'published')

  const ordered = home
    ? baseQuery
        .order('is_featured', { ascending: false })
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
        .limit(6)
    : baseQuery
        .order('sort_order', { ascending: true })
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })

  const { data, error } = await ordered
  if (!error) return (data ?? []) as PublicGalleryItem[]

  // Keep the existing public gallery working if the new migration has not
  // yet been applied or the API schema cache has not picked up its columns.
  if (error.code === '42703' || error.code === 'PGRST204') {
    const legacy = supabase.from('gallery_items').select(baseFields).eq('status', 'published')
    const result = await (home
      ? legacy.order('published_at', { ascending: false, nullsFirst: false }).order('sort_order', { ascending: true }).order('id', { ascending: true }).limit(6)
      : legacy.order('sort_order', { ascending: true }).order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: true }))

    if (result.error) {
      console.error('public gallery', result.error)
      return []
    }

    return (result.data ?? []).map((item) => ({
      ...item,
      is_featured: false,
      album_name: null,
      album_kind: 'other' as const,
      activity_year: null,
    }))
  }

  console.error('public gallery', error)
  return []
}

export async function getPublishedPartners() {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('partners')
    .select(
      'id,name,partner_type,description,logo_url,website_url,sort_order',
    )
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('public partners', error)
  }

  return data ?? []
}

export async function getPublicSiteSettings() {
  const supabase = createPublicClient()

  const { data, error } = await supabase
    .from('site_settings')
    .select(
      'contact_email,contact_phone,contact_address,instagram_url,facebook_url,x_url,updated_at',
    )
    .eq('singleton', true)
    .maybeSingle()

  if (error) {
    console.error('public site settings', error)
  }

  return data ?? null
}

export async function getPublicHomeData() {
  const [
    page,
    programs,
    news,
    partners,
    gallery,
    award,
  ] = await Promise.all([
    getPublishedSitePage('home'),
    getPublishedPrograms(),
    getPublishedNews(),
    getPublishedPartners(),
    getPublishedGallery({ home: true }),
    getPublicAwardsIndex(),
  ])

  return {
    page,
    programs: programs.slice(0, 3),
    news: news.slice(0, 3),
    partners: partners.slice(0, 8),
    gallery,
    award,
  }
}
