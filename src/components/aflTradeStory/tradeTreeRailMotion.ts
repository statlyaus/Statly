/** Shared by the margin rail and the margin strip: their colours and when motion may play. */

export interface RailColours {
  readonly upper: string;
  readonly lower: string;
}

/** The lanes' reveal and the players' arrival, written straight to the tree's own nodes. */
export function treeParts(root: Element) {
  const clip = root.querySelector<SVGRectElement>('.tt-reveal-rect');
  const players = [...root.querySelectorAll<SVGGElement>('.tt-chart-tree .tt-player')];
  return { clip, players };
}

export function hidePlayers(players: readonly SVGGElement[]) {
  for (const player of players) {
    player.style.transition = 'none';
    player.style.opacity = '0';
    player.style.transform = 'translateY(6px)';
  }
}

/** Each player fades up in turn, top to bottom, its PAV counting up from 0. Tracks timers & frames. */
export function showPlayers(players: readonly SVGGElement[], countFrames: Set<number>): number[] {
  return players.map((player, at) =>
    window.setTimeout(() => {
      player.style.transition =
        'opacity 0.5s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.5s cubic-bezier(0.2, 0.7, 0.2, 1)';
      player.style.opacity = '1';
      player.style.transform = 'none';
      const number = player.querySelector('.tt-svg-num');
      const text = number?.textContent ?? '';
      const value = Number.parseFloat(text);
      if (!number || Number.isNaN(value)) return;
      const start = performance.now();
      let activeFrame = 0;
      const count = (now: number) => {
        countFrames.delete(activeFrame);
        const q = Math.min(1, (now - start) / 700);
        number.textContent = q < 1 ? (value * (1 - (1 - q) ** 3)).toFixed(1) : text;
        if (q < 1) {
          activeFrame = requestAnimationFrame(count);
          countFrames.add(activeFrame);
        }
      };
      activeFrame = requestAnimationFrame(count);
      countFrames.add(activeFrame);
    }, at * 70)
  );
}

/** Motion only where the browser can say what the screen is and when the tree is in view. */
export const canAnimate = (query: string) =>
  typeof window.matchMedia === 'function' &&
  typeof window.IntersectionObserver === 'function' &&
  window.matchMedia(query).matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
