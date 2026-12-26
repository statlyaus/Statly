import type { ReactNode } from 'react';

/** A section's heading and the sentence or two under it. */
export function SectionHead({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <h2 id={id} className="heading-section">
        {title}
      </h2>
      <p className="mt-2 max-w-[62ch] text-pretty text-muted-foreground">{children}</p>
    </>
  );
}
