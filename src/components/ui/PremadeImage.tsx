'use client';

import Image, { type ImageProps } from 'next/image';

/**
 * The widths each set of pictures has files for, in folders beside the original. The last is as wide
 * as the original. Scripts/design/premade-image-sizes.mjs makes them; a test holds the two together.
 */
export const PREMADE_WIDTHS = {
  jumper: [128, 256, 384, 584],
  market: [640, 828, 1080, 1264],
} as const;

type PremadeSet = keyof typeof PREMADE_WIDTHS;

/** The smallest file that is wide enough, or the widest there is. */
export function premadeSrc(set: PremadeSet, src: string, width: number): string {
  const widths = PREMADE_WIDTHS[set];
  const made = widths.find((size) => size >= width) ?? widths[widths.length - 1];
  return src.replace(/[^/]+$/, `${made}/$&`);
}

/**
 * A decorative picture whose sizes were made in advance. Next.js would otherwise shrink it on the
 * first request after each release, which takes the live server seconds when a page shows many.
 */
export function PremadeImage({
  set,
  ...props
}: Omit<ImageProps, 'src' | 'alt' | 'loader'> & { set: PremadeSet; src: string }) {
  return <Image {...props} loader={({ src, width }) => premadeSrc(set, src, width)} alt="" />;
}

/**
 * A painted jumper from /public/brand/jumpers. It hangs beside its club's name, so it has no alt text.
 * It loads with the page, not on scroll, so a page printed from the top has every jumper. It loads
 * last, at low priority, which also stops React from preloading each one.
 */
export function JumperImage(
  props: Omit<ImageProps, 'src' | 'alt' | 'width' | 'height' | 'loader'> & { src: string }
) {
  return (
    <PremadeImage
      loading="eager"
      fetchPriority={props.preload ? undefined : 'low'}
      {...props}
      set="jumper"
      width={584}
      height={1058}
    />
  );
}
