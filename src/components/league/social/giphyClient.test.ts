import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ gifs: vi.fn() }));

vi.mock('@giphy/js-fetch-api', () => ({
  GiphyFetch: class {
    gifs = mocks.gifs;
  },
}));

const gif = (id: string) => ({ id, title: `GIF ${id}`, images: {} });

async function loadClient(key: string) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_GIPHY_WEB_SDK_KEY', key);
  return import('./giphyClient');
}

describe('loadGiphyGif', () => {
  beforeEach(() => {
    mocks.gifs.mockReset();
    mocks.gifs.mockImplementation(async (ids: string[]) => ({ data: ids.map(gif) }));
  });

  it('asks for the GIFs of one page of chat in a single request', async () => {
    const { loadGiphyGif } = await loadClient('test-key');

    const loaded = await Promise.all(['a', 'b', 'a'].map((id) => loadGiphyGif(id)));

    expect(loaded.map(({ id }) => id)).toEqual(['a', 'b', 'a']);
    expect(mocks.gifs).toHaveBeenCalledTimes(1);
    expect(mocks.gifs).toHaveBeenCalledWith(['a', 'b']);
  });

  it('splits more than 50 GIFs across requests', async () => {
    const { loadGiphyGif } = await loadClient('test-key');

    await Promise.all(Array.from({ length: 51 }, (_, index) => loadGiphyGif(`g${index}`)));

    expect(mocks.gifs.mock.calls.map(([ids]) => ids.length)).toEqual([50, 1]);
  });

  it('fails only the GIF that GIPHY no longer has', async () => {
    mocks.gifs.mockResolvedValue({ data: [gif('kept')] });
    const { loadGiphyGif } = await loadClient('test-key');

    const [kept, gone] = await Promise.allSettled([loadGiphyGif('kept'), loadGiphyGif('gone')]);

    expect(kept.status).toBe('fulfilled');
    expect(gone.status).toBe('rejected');
  });

  it('fails every waiting GIF when GIPHY refuses, then asks again next time', async () => {
    mocks.gifs.mockRejectedValueOnce(new Error('429'));
    const { loadGiphyGif } = await loadClient('test-key');

    const results = await Promise.allSettled([loadGiphyGif('a'), loadGiphyGif('b')]);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    await expect(loadGiphyGif('a')).resolves.toMatchObject({ id: 'a' });
  });

  it('fails without a request when no key is built in', async () => {
    const { loadGiphyGif } = await loadClient('');

    await expect(loadGiphyGif('a')).rejects.toThrow('GIPHY is not configured');
    expect(mocks.gifs).not.toHaveBeenCalled();
  });
});
