import { tradeName } from './tradePageModel';
import { clubList } from './tradeTitle';

/**
 * Text shown one way and read out another. A screen reader skips the swap mark in "Richmond ⇄
 * Geelong" or says its symbol name, and spells "GCS" letter by letter, so it hears `spoken` instead.
 */
export function ReadAs({ shown, spoken }: { shown: string; spoken: string }) {
  if (shown === spoken) return <>{shown}</>;
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{spoken}</span>
    </>
  );
}

/** A trade's clubs, shown "Richmond ⇄ Geelong" and read "Richmond and Geelong". */
export const TradeName = ({ clubs }: { clubs: readonly { clubName: string }[] }) => (
  <ReadAs shown={tradeName(clubs)} spoken={clubList(clubs)} />
);
