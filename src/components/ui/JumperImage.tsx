'use client';

import Image, { type ImageProps } from 'next/image';

const SMALL_WIDTHS = [128, 256, 384];

/**
 * The file made for this width, or the painting itself. Next.js would otherwise shrink a jumper on the
 * first request after each release, which takes the live server seconds when a page shows many.
 */
export function jumperLoader({ src, width }: { src: string; width: number }): string {
  const small = SMALL_WIDTHS.find((size) => size >= width);
  // Next.js warns in development when a loader hands back the address it was given.
  return small === undefined ? `${src}?w=584` : src.replace('/jumpers/', `/jumpers/${small}/`);
}

/** A painted jumper from /public/brand/jumpers. It hangs beside its club's name, so it has no alt text. */
export function JumperImage(
  props: Omit<ImageProps, 'src' | 'alt' | 'width' | 'height' | 'loader'> & { src: string }
) {
  return <Image {...props} loader={jumperLoader} alt="" width={584} height={1058} />;
}
