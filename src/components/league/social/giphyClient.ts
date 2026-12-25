'use client';

import { pingback } from '@giphy/js-analytics';
import { GiphyFetch } from '@giphy/js-fetch-api';

export type GiphyGif = Awaited<ReturnType<GiphyFetch['gif']>>['data'];

export const GIPHY_WEB_SDK_KEY = process.env.NEXT_PUBLIC_GIPHY_WEB_SDK_KEY?.trim() ?? '';

const clients = new Map<string, GiphyFetch>();

export function getGiphyClient(apiKey = GIPHY_WEB_SDK_KEY): GiphyFetch | null {
  if (!apiKey) return null;

  const existing = clients.get(apiKey);
  if (existing) return existing;

  const client = new GiphyFetch(apiKey);
  clients.set(apiKey, client);
  return client;
}

/** Longer than a page of chat, and within what GIPHY accepts in one request. */
const MAX_GIFS_PER_REQUEST = 50;

type GifWaiter = { resolve: (gif: GiphyGif) => void; reject: (error: unknown) => void };

const waitingGifs = new Map<string, GifWaiter[]>();

/**
 * One GIF by id. GIPHY counts every request against one hourly limit for the whole site, so the GIFs
 * a chat asks for together, such as a page of messages, go out as one request.
 */
export function loadGiphyGif(id: string): Promise<GiphyGif> {
  return new Promise((resolve, reject) => {
    if (waitingGifs.size === 0) queueMicrotask(() => void requestWaitingGifs());
    waitingGifs.set(id, [...(waitingGifs.get(id) ?? []), { resolve, reject }]);
  });
}

async function requestWaitingGifs(): Promise<void> {
  const waiting = [...waitingGifs];
  waitingGifs.clear();

  for (let start = 0; start < waiting.length; start += MAX_GIFS_PER_REQUEST) {
    const batch = waiting.slice(start, start + MAX_GIFS_PER_REQUEST);
    try {
      const client = getGiphyClient();
      if (!client) throw new Error('GIPHY is not configured');
      const { data } = await client.gifs(batch.map(([id]) => id));
      const found = new Map(data.map((gif) => [String(gif.id), gif]));
      for (const [id, waiters] of batch) {
        const gif = found.get(id);
        for (const { resolve, reject } of waiters) {
          if (gif) resolve(gif);
          else reject(new Error('GIF not found'));
        }
      }
    } catch (error) {
      for (const [, waiters] of batch) for (const { reject } of waiters) reject(error);
    }
  }
}

export function registerGiphySent(gif: GiphyGif): void {
  if (!gif.analytics_response_payload) return;

  try {
    pingback({
      analyticsResponsePayload: gif.analytics_response_payload,
      actionType: 'SENT',
    });
  } catch {
    // Analytics must never turn a successfully persisted chat message into a send error.
  }
}
