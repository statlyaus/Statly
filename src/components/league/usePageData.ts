import { useEffect, useState } from 'react';

const shown = new WeakSet<object>();

/**
 * A panel's data that the server sent with the page, for its first showing only, then null. Next keeps
 * a page's old data for Back, where it may be from before a change the coach has since saved, so a
 * panel opened again asks for its own.
 */
export function usePageData<Data extends object>(data: Data | null | undefined): Data | null {
  const [first] = useState(() => (data && !shown.has(data) ? data : null));
  useEffect(() => {
    if (data) shown.add(data);
  }, [data]);
  return first;
}
