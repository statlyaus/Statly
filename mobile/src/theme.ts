import { Platform } from 'react-native';

/** Statly's colours under the names docs/product/style-guide.md gives them. Light only, by rule. */
export const colors = {
  cobalt: '#1a2cff',
  ink: '#111111',
  stone: '#e8e6e1',
  white: '#ffffff',
  tint: '#d9ddff',
  tintText: '#1220c9',
  sun: '#ffc247',
  red: '#c81e1e',
  redText: '#a81919',
  success: '#0e5a2b',
  /** The page behind grouped lists. */
  page: '#f4f3f0',
  secondary: '#55534e',
  /** Field edges: 3:1 on white. */
  input: '#76726a',
  hairline: '#c9c5bc',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Apple asks for 44pt touch targets and Material for 48dp. */
export const touchTarget = Platform.select({ android: 48, default: 44 });

/** Reading width on tablets and in landscape. */
export const maxContentWidth = 720;

/** Text grows with the phone's text size setting. Fixed-width table cells stop here. */
export const maxDenseFontScale = 1.6;
