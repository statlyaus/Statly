import { DEFAULT_TEAM_SYMBOL_ZOOM } from '@/lib/teamSymbol';
import { getTeamLogoPositionValue, getTeamLogoZoomValue } from '../leagueTabPanelUtils';

export const TEAM_SYMBOL_UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const TEAM_SYMBOL_UPLOAD_MAX_BYTES = 2_000_000;
const TEAM_SYMBOL_CANVAS_SIZE = 256;

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error('Could not read image file.'));
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function resizeTeamSymbolDataUrl(
  dataUrl: string,
  positionX = 50,
  positionY = 50,
  zoom = DEFAULT_TEAM_SYMBOL_ZOOM
): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = TEAM_SYMBOL_CANVAS_SIZE;
      canvas.height = TEAM_SYMBOL_CANVAS_SIZE;
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Could not prepare image.'));
        return;
      }

      const size = Math.min(image.naturalWidth, image.naturalHeight) / getTeamLogoZoomValue(zoom);
      const maxSourceX = Math.max(0, image.naturalWidth - size);
      const maxSourceY = Math.max(0, image.naturalHeight - size);
      const sourceX = Math.round(maxSourceX * (getTeamLogoPositionValue(positionX) / 100));
      const sourceY = Math.round(maxSourceY * (getTeamLogoPositionValue(positionY) / 100));
      context.drawImage(
        image,
        sourceX,
        sourceY,
        size,
        size,
        0,
        0,
        TEAM_SYMBOL_CANVAS_SIZE,
        TEAM_SYMBOL_CANVAS_SIZE
      );
      resolve(canvas.toDataURL('image/webp', 0.82));
    };
    image.onerror = () => reject(new Error('Could not load image file.'));
    image.src = dataUrl;
  });
}
