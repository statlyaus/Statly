const ALLOWED_DATA_URL_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/webp;base64,',
] as const;

const INVALID_TEAM_SYMBOL_MESSAGE =
  'Team symbol must be an http(s) URL or a PNG, JPEG, or WebP data URL';

export const MAX_TEAM_SYMBOL_DATA_URL_LENGTH = 120_000;
export const DEFAULT_TEAM_SYMBOL_POSITION = 50;
export const DEFAULT_TEAM_SYMBOL_ZOOM = 1;
export const MIN_TEAM_SYMBOL_ZOOM = 1;
export const MAX_TEAM_SYMBOL_ZOOM = 3;

export function normalizeTeamSymbolUrl(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value !== 'string') {
    throw new Error(INVALID_TEAM_SYMBOL_MESSAGE);
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:')) {
    if (!ALLOWED_DATA_URL_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
      throw new Error(INVALID_TEAM_SYMBOL_MESSAGE);
    }

    if (trimmed.length > MAX_TEAM_SYMBOL_DATA_URL_LENGTH) {
      throw new Error('Uploaded team symbol is too large');
    }

    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(INVALID_TEAM_SYMBOL_MESSAGE);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(INVALID_TEAM_SYMBOL_MESSAGE);
  }

  return parsed.toString();
}

export function normalizeTeamSymbolPosition(
  value: unknown,
  fallback = DEFAULT_TEAM_SYMBOL_POSITION
): number {
  if (value === null || value === undefined || value === '') return fallback;

  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(parsed)) return fallback;

  return Math.max(0, Math.min(100, Math.round(parsed)));
}

export function normalizeTeamSymbolZoom(
  value: unknown,
  fallback = DEFAULT_TEAM_SYMBOL_ZOOM
): number {
  if (value === null || value === undefined || value === '') return fallback;

  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(parsed)) return fallback;

  return Math.max(
    MIN_TEAM_SYMBOL_ZOOM,
    Math.min(MAX_TEAM_SYMBOL_ZOOM, Math.round(parsed * 20) / 20)
  );
}

/** Where a team symbol's picture sits in its square and how far it is zoomed in. */
// A type, not an interface, so it fits Prisma JSON columns (chat messages store their author).
export type TeamSymbolFraming = {
  positionX: number;
  positionY: number;
  zoom: number;
};

/** Prisma select fields for a member's team symbol framing. */
export const TEAM_SYMBOL_FRAMING_SELECT = {
  teamLogoPositionX: true,
  teamLogoPositionY: true,
  teamLogoZoom: true,
} as const;

/**
 * The framing a member saved for their team symbol, or undefined when there is no symbol or it
 * sits at the centre at full size, so read models only carry it when it changes the picture.
 * Prisma reads select the fields with `TEAM_SYMBOL_FRAMING_SELECT`.
 */
export function teamSymbolFramingOf(member: {
  teamLogoUrl?: string | null;
  teamLogoPositionX?: number | null;
  teamLogoPositionY?: number | null;
  teamLogoZoom?: number | null;
}): TeamSymbolFraming | undefined {
  if (!member.teamLogoUrl) return undefined;
  const framing = {
    positionX: normalizeTeamSymbolPosition(member.teamLogoPositionX),
    positionY: normalizeTeamSymbolPosition(member.teamLogoPositionY),
    zoom: normalizeTeamSymbolZoom(member.teamLogoZoom),
  };
  return framing.positionX === DEFAULT_TEAM_SYMBOL_POSITION &&
    framing.positionY === DEFAULT_TEAM_SYMBOL_POSITION &&
    framing.zoom === DEFAULT_TEAM_SYMBOL_ZOOM
    ? undefined
    : framing;
}

/** `teamLogoFraming` for a read model row beside `teamLogoUrl`, left out at the default framing. */
export function teamLogoFramingFields(member: Parameters<typeof teamSymbolFramingOf>[0]): {
  teamLogoFraming?: TeamSymbolFraming;
} {
  const framing = teamSymbolFramingOf(member);
  return framing ? { teamLogoFraming: framing } : {};
}

/** `logoFraming` for a row whose symbol field is `logoUrl`, left out at the default framing. */
export function logoFramingFields(member: Parameters<typeof teamSymbolFramingOf>[0]): {
  logoFraming?: TeamSymbolFraming;
} {
  const framing = teamSymbolFramingOf(member);
  return framing ? { logoFraming: framing } : {};
}

/**
 * The inline style that frames a team symbol's img (object-cover) the way its owner set it in team
 * settings, matching the settings preview. Undefined leaves it centred at full size.
 */
export function teamSymbolImageStyle(
  framing: TeamSymbolFraming | undefined
): { objectPosition: string; transform: string; transformOrigin: string } | undefined {
  if (!framing) return undefined;
  const objectPosition = `${framing.positionX}% ${framing.positionY}%`;
  return { objectPosition, transform: `scale(${framing.zoom})`, transformOrigin: objectPosition };
}
