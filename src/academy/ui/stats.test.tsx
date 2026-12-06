// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const ensureParams = vi.fn(async () => {});
vi.mock('../study/params', () => ({ ensureParams }));
vi.mock('../study/api', () => ({
  listReviewsSince: async () => [], listCardStats: async () => [], listAllTopics: async () => [], listSubjects: async () => [],
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Estadísticas (D)', () => {
  it('carga tus parámetros de FSRS antes de calcular', async () => {
    const { Stats } = await import('./Stats');
    const host = document.createElement('div');
    await act(async () => { createRoot(host).render(<Stats />); });
    expect(ensureParams).toHaveBeenCalled();
  });
});
