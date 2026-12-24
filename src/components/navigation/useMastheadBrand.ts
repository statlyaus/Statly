import { useEffect, useRef, useState, type RefObject } from 'react';

type Brand = 'hidden' | 'revealed' | 'fixed';

/**
 * Whether a header shows its logo on a page that opens with `BrandMasthead`: `hidden` while the giant
 * wordmark is in view, `revealed` once it has scrolled behind the header, and `fixed` where there is
 * no wordmark to repeat (another page, or an error page standing in for this one).
 *
 * `page` names the masthead page, so the next one starts hidden; null means the page has none. Put
 * the ref on the logo, inside its `<header>`.
 */
export function useMastheadBrand(page: string | null): {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly brand: Brand;
} {
  const ref = useRef<HTMLDivElement>(null);
  const [shownOn, setShownOn] = useState<{
    readonly page: string;
    readonly brand: 'revealed' | 'fixed';
  } | null>(null);

  useEffect(() => {
    if (page === null) return undefined;
    const wordmark = document.querySelector('[data-masthead-wordmark]');
    if (!wordmark) {
      setShownOn({ page, brand: 'fixed' });
      return undefined;
    }
    const barHeight = ref.current?.closest('header')?.clientHeight ?? 0;
    const observer = new IntersectionObserver(
      ([entry]) => setShownOn(entry?.isIntersecting ? null : { page, brand: 'revealed' }),
      { rootMargin: `-${barHeight}px 0px 0px 0px` }
    );
    observer.observe(wordmark);
    return () => observer.disconnect();
  }, [page]);

  if (page === null) return { ref, brand: 'fixed' };
  return { ref, brand: shownOn?.page === page ? shownOn.brand : 'hidden' };
}
