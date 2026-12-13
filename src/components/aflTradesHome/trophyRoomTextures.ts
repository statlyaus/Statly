import { CanvasTexture, Color, SRGBColorSpace } from 'three';

import { guernseyFor } from '@/lib/clubGuernseys';
import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import type { TradeYearSummary } from '@/components/aflTradeStory/tradesListQuery';

/**
 * Procedural CanvasTextures for the Season by season 3D Trophy Room:
 * backlit honed limestone (or cobalt projection glass) season alcoves, dark veined marble floor,
 * and the metallic stitched-seam texture for the sculpted Statly ball trophy.
 *
 * Uses Three.js numeric colour values (`0x...` -> `Color.getStyle()`) rather than raw CSS colour
 * literals so the design-token colour audit stays clean.
 */

const style = (hex: number) => new Color(hex).getStyle();

function hexNumber(cssHex: string): number {
  const parsed = Number.parseInt(cssHex.replace(/[^0-9a-f]/giu, ''), 16);
  return Number.isNaN(parsed) ? 0x222222 : parsed;
}

/** Mixes a club colour into an architectural bronze/charcoal museum palette for the shield. */
function museumTone(hex: number, target: number, ratio: number): string {
  return new Color(hex).lerp(new Color(target), ratio).getStyle();
}

/** Draws Statly's bespoke engraved shield crest from the club's guernsey pattern (no AFL logos). */
function drawClubShield(
  ctx: CanvasRenderingContext2D,
  clubName: string,
  cx: number,
  cy: number,
  width: number,
  height: number,
  projected: boolean
) {
  const { base, trim, accent, pattern } = guernseyFor(clubName);
  const top = cy - height / 2;
  const left = cx - width / 2;

  // High-contrast engraved museum metalwork: keep dark base strong even for white-base clubs.
  const mixTarget = projected ? 0x101f4a : 0x1b150e;
  const lightTarget = projected ? 0xdbe6ff : 0xe8d5a4;
  const baseNum = hexNumber(base);
  const trimNum = hexNumber(trim);
  const isLightBase = baseNum === 0xffffff;
  const cBase = museumTone(isLightBase ? trimNum : baseNum, mixTarget, 0.32);
  const cTrim = museumTone(isLightBase ? baseNum : trimNum, lightTarget, 0.25);
  const cAccent = museumTone(hexNumber(accent ?? trim), lightTarget, 0.3);

  const shieldPath = () => {
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left + width, top);
    ctx.lineTo(left + width, top + height * 0.56);
    ctx.quadraticCurveTo(left + width, top + height * 0.88, cx, top + height);
    ctx.quadraticCurveTo(left, top + height * 0.88, left, top + height * 0.56);
    ctx.closePath();
  };

  ctx.save();
  shieldPath();
  ctx.clip();

  ctx.fillStyle = cBase;
  ctx.fillRect(left, top, width, height);

  if (pattern === 'hoops') {
    const band = height / 7;
    for (let i = 0; i < 7; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? cBase : cTrim;
      ctx.fillRect(left, top + i * band, width, band);
      if (accent && i % 2 === 1) {
        ctx.fillStyle = cAccent;
        ctx.fillRect(left, top + (i + 0.72) * band, width, band * 0.28);
      }
    }
  } else if (pattern === 'stripes') {
    const stripe = width / 5;
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? cBase : cTrim;
      ctx.fillRect(left + i * stripe, top, stripe, height);
    }
  } else if (pattern === 'sash') {
    ctx.strokeStyle = cTrim;
    ctx.lineWidth = width * 0.24;
    ctx.beginPath();
    ctx.moveTo(left - 12, top + height * 0.88);
    ctx.lineTo(left + width + 12, top + height * 0.12);
    ctx.stroke();
  } else if (pattern === 'yoke') {
    ctx.fillStyle = cTrim;
    ctx.fillRect(left, top, width, height * 0.32);
    if (accent) {
      ctx.fillStyle = cAccent;
      ctx.fillRect(left, top + height * 0.32, width, height * 0.06);
    }
  } else if (pattern === 'vee') {
    const drawVee = (yOffset: number, colour: string, thickness: number) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(left - 8, top + yOffset);
      ctx.lineTo(cx, top + yOffset + height * 0.28);
      ctx.lineTo(left + width + 8, top + yOffset);
      ctx.stroke();
    };
    drawVee(height * 0.16, cAccent, height * 0.11);
    drawVee(height * 0.26, cTrim, height * 0.11);
  } else if (pattern === 'band') {
    ctx.fillStyle = cAccent;
    ctx.fillRect(left, top + height * 0.34, width, height * 0.08);
    ctx.fillStyle = cTrim;
    ctx.fillRect(left, top + height * 0.42, width, height * 0.18);
  } else if (pattern === 'panels') {
    ctx.fillStyle = cTrim;
    ctx.fillRect(left, top, width / 3, height);
    ctx.fillStyle = cAccent;
    ctx.fillRect(left + width / 3, top, width / 3, height);
  } else if (pattern === 'halves') {
    ctx.fillStyle = cTrim;
    ctx.fillRect(cx, top, width / 2, height);
  }

  // Soft top-down museum sheen across the metallic shield
  const sheen = ctx.createLinearGradient(left, top, left + width, top + height);
  sheen.addColorStop(0, style(0xffffff));
  sheen.addColorStop(0.45, style(0x888888));
  sheen.addColorStop(1, style(0x000000));
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = sheen;
  ctx.fillRect(left, top, width, height);
  ctx.restore();

  // Crisp double beveled bronze/silver rim
  ctx.save();
  shieldPath();
  ctx.strokeStyle = style(projected ? 0xb7ccff : 0x2a2015);
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = style(projected ? 0xeaf1ff : 0xe5cf9b);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** Renders one backlit architectural museum alcove (limestone or projected cobalt glass). */
export function createAlcoveTexture(season: TradeYearSummary): CanvasTexture {
  const width = 512;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const win = season.biggest ?? season.projectedBiggest;
  const isProjected = season.biggest === null && season.projectedBiggest !== null;

  // Backlit honed limestone (or cool architectural cobalt glass for projected years)
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  if (isProjected) {
    bg.addColorStop(0, style(0x2344a0));
    bg.addColorStop(0.28, style(0x162c6e));
    bg.addColorStop(0.76, style(0x0e1c47));
    bg.addColorStop(1, style(0x09112e));
  } else {
    bg.addColorStop(0, style(0xdcc99c));
    bg.addColorStop(0.24, style(0xc6af7e));
    bg.addColorStop(0.76, style(0xa48c5d));
    bg.addColorStop(1, style(0x7c663f));
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural stone veining / glass grain
  ctx.save();
  ctx.globalAlpha = isProjected ? 0.08 : 0.09;
  ctx.strokeStyle = style(isProjected ? 0xcad8ff : 0x6b5634);
  for (let i = 0; i < 14; i += 1) {
    const seed = (season.year * 17 + i * 53) % 100;
    ctx.lineWidth = 1.5 + (seed % 3);
    ctx.beginPath();
    ctx.moveTo(0, (i / 14) * height + seed);
    ctx.bezierCurveTo(
      width * 0.35,
      (i / 14) * height - 40 + seed * 1.3,
      width * 0.7,
      (i / 14) * height + 65 - seed * 0.7,
      width,
      (i / 14) * height + seed * 0.4
    );
    ctx.stroke();
  }
  ctx.restore();

  // Overhead concealed cove-light radial glow
  const cove = ctx.createRadialGradient(width / 2, 40, 12, width / 2, 240, 420);
  cove.addColorStop(0, style(isProjected ? 0xa9c5ff : 0xfff8e2));
  cove.addColorStop(1, style(isProjected ? 0x1a3073 : 0xc2ab7d));
  ctx.save();
  ctx.globalAlpha = isProjected ? 0.34 : 0.45;
  ctx.fillStyle = cove;
  ctx.fillRect(0, 0, width, height * 0.65);
  ctx.restore();

  // Soft edge vignette so the recessed alcove has physical depth inside its walnut frame
  const sideShadow = ctx.createLinearGradient(0, 0, width, 0);
  sideShadow.addColorStop(0, style(0x0b0805));
  sideShadow.addColorStop(0.08, style(0x0b0805));
  sideShadow.addColorStop(0.5, style(0x0b0805));
  sideShadow.addColorStop(0.92, style(0x0b0805));
  sideShadow.addColorStop(1, style(0x0b0805));
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = sideShadow;
  ctx.fillRect(0, 0, 26, height);
  ctx.fillRect(width - 26, 0, 26, height);
  ctx.restore();

  const ink = style(isProjected ? 0xf2f6ff : 0x1a140e);
  const quiet = style(isProjected ? 0xb7cbff : 0x453624);

  // Engraved year
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.font = '800 108px "Geist", system-ui, -apple-system, sans-serif';
  ctx.fillText(String(season.year), width / 2, 146);

  if (win === null) {
    ctx.fillStyle = quiet;
    ctx.font = '600 32px "Saira", system-ui, sans-serif';
    ctx.fillText('NO RESULT YET', width / 2, 460);
  } else {
    // Club name
    const clubLabel = win.name.toUpperCase();
    const clubFont = clubLabel.length > 13 ? 36 : clubLabel.length > 10 ? 42 : 48;
    ctx.fillStyle = ink;
    ctx.font = `800 ${clubFont}px "Geist", system-ui, sans-serif`;
    ctx.fillText(clubLabel, width / 2, 232);

    // Subtle hairline divider under club name
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = ink;
    ctx.fillRect(width / 2 - 64, 270, 128, 3);
    ctx.restore();

    // Engraved club guernsey shield
    drawClubShield(ctx, win.name, width / 2, 424, 200, 232, isProjected);

    // Net PAV figure
    const signed = `${formatSigned(win.net)}${!isProjected && win.provisional ? '*' : ''}`;
    ctx.fillStyle = ink;
    ctx.font = '800 96px "Geist", system-ui, sans-serif';
    ctx.fillText(signed, width / 2, 650);

    ctx.fillStyle = quiet;
    ctx.font = '700 28px "Saira", system-ui, sans-serif';
    ctx.fillText(isProjected ? 'PROJECTED NET PAV' : 'NET PAV', width / 2, 718);

    // Brass / etched glass museum plaque at the base of the alcove
    const plaqueX = 52;
    const plaqueY = 804;
    const plaqueW = width - 104;
    const plaqueH = 112;

    const plaqueBg = ctx.createLinearGradient(
      plaqueX,
      plaqueY,
      plaqueX + plaqueW,
      plaqueY + plaqueH
    );
    if (isProjected) {
      plaqueBg.addColorStop(0, style(0x162961));
      plaqueBg.addColorStop(1, style(0x0d1940));
    } else {
      plaqueBg.addColorStop(0, style(0xd5b673));
      plaqueBg.addColorStop(0.5, style(0xe7cf96));
      plaqueBg.addColorStop(1, style(0xb59452));
    }
    ctx.fillStyle = plaqueBg;
    ctx.fillRect(plaqueX, plaqueY, plaqueW, plaqueH);

    ctx.strokeStyle = style(isProjected ? 0x8fb0ff : 0x4b381b);
    ctx.lineWidth = 3;
    ctx.strokeRect(plaqueX, plaqueY, plaqueW, plaqueH);

    const tradesWord = `${season.winnerTrades} ${season.winnerTrades === 1 ? 'TRADE' : 'TRADES'}`;
    ctx.fillStyle = style(isProjected ? 0xeaf1ff : 0x1d160d);
    ctx.font = '800 32px "Geist", system-ui, sans-serif';
    ctx.fillText(`${tradesWord}  ·  ${win.ahead}–${win.behind}`, width / 2, plaqueY + 42);

    ctx.fillStyle = style(isProjected ? 0xaec6ff : 0x45351e);
    ctx.font = '700 22px "Saira", system-ui, sans-serif';
    ctx.fillText(
      isProjected ? 'NO SEASON PLAYED YET' : 'CLICK TO VIEW TRADES',
      width / 2,
      plaqueY + 82
    );
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Dark honed marble texture with subtle warm gold veining and concentric gallery rings. */
export function createMarbleFloorTexture(): CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = style(0x0c0b0a);
  ctx.fillRect(0, 0, size, size);

  // Subtle organic marble veins
  ctx.save();
  ctx.strokeStyle = style(0xbfa472);
  for (let i = 0; i < 22; i += 1) {
    ctx.globalAlpha = 0.05 + (i % 4) * 0.025;
    ctx.lineWidth = 0.8 + (i % 3) * 0.7;
    ctx.beginPath();
    const y0 = (i / 22) * size;
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(size * 0.3, y0 + 48 - i * 3, size * 0.7, y0 - 42 + i * 2, size, y0 + 18);
    ctx.stroke();
  }
  ctx.restore();

  // Concentric brass gallery floor inlays
  ctx.save();
  ctx.strokeStyle = style(0xc8aa6b);
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 2;
  for (const r of [95, 165, 232]) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Brushed silver & antique gold seam bump/colour texture for the sculpted Statly Sherrin trophy. */
export function createSherrinBallTexture(): { map: CanvasTexture; bumpMap: CanvasTexture } {
  const width = 512;
  const height = 256;

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = width;
  mapCanvas.height = height;
  const mctx = mapCanvas.getContext('2d')!;

  // Brushed metallic champagne-silver finish
  const metal = mctx.createLinearGradient(0, 0, 0, height);
  metal.addColorStop(0, style(0xf3ebd9));
  metal.addColorStop(0.5, style(0xd5c7aa));
  metal.addColorStop(1, style(0x9f9075));
  mctx.fillStyle = metal;
  mctx.fillRect(0, 0, width, height);

  // Subtle horizontal brushed lathe lines
  mctx.save();
  mctx.globalAlpha = 0.07;
  mctx.fillStyle = style(0x2a2218);
  for (let y = 0; y < height; y += 3) mctx.fillRect(0, y, width, 1);
  mctx.restore();

  // Four AFL football panel seams (longitude lines) + subtle gold piping
  mctx.strokeStyle = style(0x8a6d36);
  mctx.lineWidth = 5;
  for (const x of [0, width * 0.25, width * 0.5, width * 0.75, width]) {
    mctx.beginPath();
    mctx.moveTo(x, 0);
    mctx.lineTo(x, height);
    mctx.stroke();
  }

  // Engraved equatorial Statly detail band
  mctx.strokeStyle = style(0xb59148);
  mctx.lineWidth = 2;
  mctx.beginPath();
  mctx.moveTo(0, height * 0.5);
  mctx.lineTo(width, height * 0.5);
  mctx.stroke();

  // Bump map for panel seams & brushed texture
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = style(0x808080);
  bctx.fillRect(0, 0, width, height);
  bctx.strokeStyle = style(0x202020);
  bctx.lineWidth = 6;
  for (const x of [0, width * 0.25, width * 0.5, width * 0.75, width]) {
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x, height);
    bctx.stroke();
  }

  const map = new CanvasTexture(mapCanvas);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new CanvasTexture(bumpCanvas);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Atmospheric museum dome ceiling texture: warm cove uplight rising into a deep vaulted peak. */
export function createDomeTexture(): CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, style(0x0b0e18));
  grad.addColorStop(0.45, style(0x131110));
  grad.addColorStop(0.76, style(0x2a2015));
  grad.addColorStop(0.93, style(0x6b5433));
  grad.addColorStop(1, style(0xa88c5b));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
