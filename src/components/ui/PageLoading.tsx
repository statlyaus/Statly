import { Spinner } from '@/components/ui/Spinner';

/**
 * The loading screen for the signed-in app, sign-in pages and dashboard while a server page renders.
 * The public pages have none on purpose: they are rendered on the server and cached, and a loading
 * screen at the app root hid them behind a spinner until a script swapped them in, so with scripts
 * off every public page was a spinner.
 */
export function PageLoading() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4 py-12">
      <Spinner label="Loading the page" />
    </div>
  );
}
