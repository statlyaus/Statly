import type React from 'react';

/** The page's column, shared by the band and the leagues under it. */
export const pageEdge = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8';

/** The cobalt band the leagues page opens with, over the MCG drawing of the home pages. */
export function LeaguesBand({ children }: { children?: React.ReactNode }) {
  return (
    <header className="ground-cobalt relative overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative artwork cropped by CSS */}
      <img
        src="/brand/masthead-mcg.svg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full object-cover object-right-bottom [mask-image:linear-gradient(to_right,transparent_45%,black_65%)] max-md:opacity-50"
      />
      <div className={`${pageEdge} relative py-7 md:py-9`}>
        <h1 className="heading-hub text-foreground">Your leagues</h1>
        {/* As tall as the buttons, so the band keeps its height while they are not there. */}
        <div className="mt-5 flex min-h-11 gap-2">{children}</div>
      </div>
    </header>
  );
}
