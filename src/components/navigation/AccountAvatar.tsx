'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

/**
 * The signed-in person's picture from their sign-in provider, or their first initial when there is
 * none or it fails to load (Apple, Lockups: show the real picture before initials). The caller sets
 * the size and colours on `className`; the button or card around it carries the name.
 */
export function AccountAvatar({
  photoURL,
  initial,
  className,
}: {
  photoURL: string | null | undefined;
  initial: string;
  className: string;
}) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const showPhoto = Boolean(photoURL) && failedPhotoUrl !== photoURL;

  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center overflow-hidden', className)}
    >
      {showPhoto && photoURL ? (
        // eslint-disable-next-line @next/next/no-img-element -- external OAuth avatar URL with fallback
        <img
          src={photoURL}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedPhotoUrl(photoURL)}
          className="size-full object-cover"
        />
      ) : (
        initial
      )}
    </span>
  );
}
