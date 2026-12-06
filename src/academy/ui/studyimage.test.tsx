// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const imageUrl = vi.fn(async () => 'https://x/old');
const refreshImageUrl = vi.fn(async () => 'https://x/new');
vi.mock('../study/api', () => ({ imageUrl, refreshImageUrl }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('StudyImage (B13)', () => {
  it('si la dirección firmada falla, pide otra una sola vez', async () => {
    const { StudyImage, PageImagesCtx } = await import('./Figures');
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => { root.render(<PageImagesCtx.Provider value={{ ownerId: 'u', pageId: 'p' } as never}><StudyImage src="a.png" alt="a" /></PageImagesCtx.Provider>); });
    const img = host.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://x/old');
    await act(async () => { img.dispatchEvent(new Event('error')); });
    expect(refreshImageUrl).toHaveBeenCalledTimes(1);
    expect(host.querySelector('img')!.getAttribute('src')).toBe('https://x/new');
    await act(async () => { host.querySelector('img')!.dispatchEvent(new Event('error')); });
    expect(refreshImageUrl).toHaveBeenCalledTimes(1);
  });
});
