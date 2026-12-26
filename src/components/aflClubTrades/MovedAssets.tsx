import { nameList } from '@/components/aflTradeStory/tradePageModel';

import { nameText, pavText, pickText, type ClubTradeAsset } from './clubTradesModel';

/** What moved, in words: the player first, then the pick he came from. */
function assetWords(asset: ClubTradeAsset) {
  const pick = asset.pick === null ? null : pickText(asset.pick);
  const player = asset.player === null ? null : nameText(asset.player);
  return {
    name: player ?? (asset.unused ? 'Not used' : pick),
    share: asset.share ? ' (share)' : '',
    plus: asset.plus ? `, plus ${nameList(asset.plus.map(nameText))}` : '',
    pick: player !== null || asset.unused ? pick : null,
  };
}

/** One asset as a row: who or what it is, the pick behind it, and its value to the club. */
function AssetRow({ asset, note }: { asset: ClubTradeAsset; note?: string | undefined }) {
  const { name, share, plus, pick } = assetWords(asset);
  const from = [pick, asset.at === null ? null : `used by ${asset.at}`].filter(Boolean).join(', ');
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <span className="min-w-0">
        <span className="font-semibold">{name}</span>
        {share}
        {plus}
        {from ? <span className="text-sm text-muted-foreground"> {from}</span> : null}
        {note ? <span className="block text-sm text-muted-foreground">{note}</span> : null}
      </span>
      <span className="tabular-nums">{pavText(asset.pav)}</span>
    </li>
  );
}

/** One side of a trade. Past `most` rows it counts the rest, which the trade's own page lists. */
export function AssetList({
  title,
  assets,
  most = Infinity,
  note,
}: {
  title: string;
  assets: readonly ClubTradeAsset[];
  most?: number;
  note?: (asset: ClubTradeAsset) => string | undefined;
}) {
  const sorted = usedFirst(assets);
  // One left over takes the row its count would.
  const shown = sorted.length === most + 1 ? sorted : sorted.slice(0, most);
  const rest = sorted.length - shown.length;
  return (
    <div>
      <h4 className="border-b-2 border-foreground pb-1.5 font-display text-sm font-bold">
        {title}
      </h4>
      {assets.length === 0 ? <p className="py-2 text-muted-foreground">Nothing</p> : null}
      <ul>
        {shown.map((asset) => (
          <AssetRow key={asset.id} asset={asset} note={note?.(asset)} />
        ))}
      </ul>
      {rest > 0 ? <p className="text-sm text-muted-foreground">and {rest} more</p> : null}
    </div>
  );
}

/** Picks nobody used go last, below one worth less than nothing. */
const usedFirst = (assets: readonly ClubTradeAsset[]) =>
  [...assets].sort((left, right) => Number(left.unused) - Number(right.unused));

/** One side of a trade as a sentence part: "Jacob Farrow 2025 round 1, 1 pick not used". */
export function AssetWords({ assets }: { assets: readonly ClubTradeAsset[] }) {
  const used = assets.filter(({ unused }) => !unused);
  const unused = assets.length - used.length;
  return (
    <>
      {assets.length === 0 ? 'nothing' : null}
      {used.map((asset, at) => {
        const { name, share, plus, pick } = assetWords(asset);
        return (
          <span key={asset.id}>
            {at > 0 ? ', ' : ''}
            <span className={asset.player === null ? 'text-muted-foreground' : 'font-semibold'}>
              {name}
            </span>
            {share}
            {plus}
            {pick ? <span className="text-muted-foreground"> {pick}</span> : null}
          </span>
        );
      })}
      {unused > 0 ? (
        <span className="text-muted-foreground">
          {used.length > 0 ? ', ' : ''}
          {unused} {unused === 1 ? 'pick' : 'picks'} not used
        </span>
      ) : null}
    </>
  );
}
