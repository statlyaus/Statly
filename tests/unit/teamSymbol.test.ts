import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TEAM_SYMBOL_POSITION,
  DEFAULT_TEAM_SYMBOL_ZOOM,
  MAX_TEAM_SYMBOL_DATA_URL_LENGTH,
  normalizeTeamSymbolPosition,
  normalizeTeamSymbolUrl,
  normalizeTeamSymbolZoom,
  teamSymbolFramingOf,
  teamSymbolImageStyle,
} from '@/lib/teamSymbol';

const INVALID_TEAM_SYMBOL_MESSAGE =
  'Team symbol must be an http(s) URL or a PNG, JPEG, or WebP data URL';

describe('team symbol validation', () => {
  it('accepts http and https image URLs', () => {
    expect(normalizeTeamSymbolUrl(' https://cdn.example.com/team.png ')).toBe(
      'https://cdn.example.com/team.png'
    );
    expect(normalizeTeamSymbolUrl('http://example.com/logo.webp')).toBe(
      'http://example.com/logo.webp'
    );
  });

  it('accepts small png jpeg and webp data URLs', () => {
    expect(normalizeTeamSymbolUrl('data:image/png;base64,abc123')).toBe(
      'data:image/png;base64,abc123'
    );
    expect(normalizeTeamSymbolUrl('data:image/jpeg;base64,abc123')).toBe(
      'data:image/jpeg;base64,abc123'
    );
    expect(normalizeTeamSymbolUrl('data:image/webp;base64,abc123')).toBe(
      'data:image/webp;base64,abc123'
    );
  });

  it('turns blank and null values into null so the symbol can be cleared', () => {
    expect(normalizeTeamSymbolUrl('')).toBeNull();
    expect(normalizeTeamSymbolUrl('   ')).toBeNull();
    expect(normalizeTeamSymbolUrl(null)).toBeNull();
    expect(normalizeTeamSymbolUrl(undefined)).toBeNull();
  });

  it('rejects unsafe or unsupported values', () => {
    expect(() => normalizeTeamSymbolUrl('javascript:alert(1)')).toThrow(
      INVALID_TEAM_SYMBOL_MESSAGE
    );
    expect(() => normalizeTeamSymbolUrl('ftp://example.com/logo.png')).toThrow(
      INVALID_TEAM_SYMBOL_MESSAGE
    );
    expect(() => normalizeTeamSymbolUrl('data:image/svg+xml;base64,abc123')).toThrow(
      INVALID_TEAM_SYMBOL_MESSAGE
    );
    expect(() => normalizeTeamSymbolUrl({ src: 'https://cdn.example.com/team.png' })).toThrow(
      INVALID_TEAM_SYMBOL_MESSAGE
    );
  });

  it('rejects oversized data URLs', () => {
    const oversized = `data:image/png;base64,${'a'.repeat(MAX_TEAM_SYMBOL_DATA_URL_LENGTH)}`;

    expect(() => normalizeTeamSymbolUrl(oversized)).toThrow('Uploaded team symbol is too large');
  });

  it('normalizes team symbol focus positions to percentages', () => {
    expect(normalizeTeamSymbolPosition(25)).toBe(25);
    expect(normalizeTeamSymbolPosition('75')).toBe(75);
    expect(normalizeTeamSymbolPosition(25.6)).toBe(26);
    expect(normalizeTeamSymbolPosition(-20)).toBe(0);
    expect(normalizeTeamSymbolPosition(140)).toBe(100);
  });

  it('falls back to centered focus for missing or invalid positions', () => {
    expect(normalizeTeamSymbolPosition(undefined)).toBe(DEFAULT_TEAM_SYMBOL_POSITION);
    expect(normalizeTeamSymbolPosition(null)).toBe(DEFAULT_TEAM_SYMBOL_POSITION);
    expect(normalizeTeamSymbolPosition('not-a-number')).toBe(DEFAULT_TEAM_SYMBOL_POSITION);
    expect(normalizeTeamSymbolPosition(undefined, 35)).toBe(35);
  });

  it('normalizes team symbol zoom to the supported crop range', () => {
    expect(normalizeTeamSymbolZoom(1.5)).toBe(1.5);
    expect(normalizeTeamSymbolZoom('2.34')).toBe(2.35);
    expect(normalizeTeamSymbolZoom(0.25)).toBe(1);
    expect(normalizeTeamSymbolZoom(4)).toBe(3);
  });

  it('falls back to default zoom for missing or invalid values', () => {
    expect(normalizeTeamSymbolZoom(undefined)).toBe(DEFAULT_TEAM_SYMBOL_ZOOM);
    expect(normalizeTeamSymbolZoom(null)).toBe(DEFAULT_TEAM_SYMBOL_ZOOM);
    expect(normalizeTeamSymbolZoom('not-a-number')).toBe(DEFAULT_TEAM_SYMBOL_ZOOM);
    expect(normalizeTeamSymbolZoom(undefined, 1.75)).toBe(1.75);
  });
});

describe('team symbol framing', () => {
  const symbol = {
    teamLogoUrl: 'https://cdn.example.com/team.png',
    teamLogoPositionX: 50,
    teamLogoPositionY: 50,
    teamLogoZoom: 1,
  };

  it('carries no framing for a symbol at the centre and full size, or for no symbol', () => {
    expect(teamSymbolFramingOf(symbol)).toBeUndefined();
    expect(
      teamSymbolFramingOf({
        teamLogoUrl: symbol.teamLogoUrl,
        teamLogoPositionX: null,
        teamLogoPositionY: null,
        teamLogoZoom: null,
      })
    ).toBeUndefined();
    expect(teamSymbolFramingOf({ ...symbol, teamLogoUrl: null, teamLogoZoom: 2 })).toBeUndefined();
  });

  it('carries a saved framing, within the allowed range', () => {
    expect(
      teamSymbolFramingOf({
        ...symbol,
        teamLogoPositionX: 120,
        teamLogoPositionY: 20,
        teamLogoZoom: 2.03,
      })
    ).toEqual({ positionX: 100, positionY: 20, zoom: 2.05 });
  });

  it('frames the picture the way the settings preview does', () => {
    expect(teamSymbolImageStyle({ positionX: 70, positionY: 30, zoom: 2 })).toEqual({
      objectPosition: '70% 30%',
      transform: 'scale(2)',
      transformOrigin: '70% 30%',
    });
    expect(teamSymbolImageStyle(undefined)).toBeUndefined();
  });
});
