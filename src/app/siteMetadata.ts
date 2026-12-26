import type { Metadata } from 'next';

import { STATLY_PUBLIC_ORIGIN } from '@/lib/statlyOrigins';

/** The public site's address. The root layout's `metadataBase`, so page paths resolve against it. */
export const SITE_ORIGIN = STATLY_PUBLIC_ORIGIN;

export interface ShareImage {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export interface PublicPageMetadata {
  readonly title: string;
  readonly description: string;
  /** The page's own path, or its full address on another Statly site: its canonical address and its
   * share card's link. */
  readonly path: string;
  readonly type?: 'website' | 'article';
  /** A page-specific share image. The site has no default one, so other pages share as text. */
  readonly image?: ShareImage;
}

/**
 * The canonical link and share card tags of one public page. A filtered copy of a page (`?year=`)
 * points back at the page itself.
 */
export function publicPageMetadata({
  title,
  description,
  path,
  type = 'website',
  image,
}: PublicPageMetadata): Metadata {
  const images = image ? [image] : undefined;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: 'Statly', type, images },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title,
      description,
      images,
    },
  };
}
