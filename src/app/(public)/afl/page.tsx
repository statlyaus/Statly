import { redirect } from 'next/navigation';

/**
 * The AFL hub. Addresses are sport first, product second: /afl/trades, later /afl/draft,
 * /afl/fantasy. While the trades are the only section (the draft record is hidden until a reviewed
 * factual release is published), /afl sends readers straight to them rather than show a page with
 * one card. Bring the hub back when a second section goes public. The redirect is temporary (307),
 * so search engines keep /afl for then.
 */
export default function AflHubPage() {
  redirect('/afl/trades');
}
