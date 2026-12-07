// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const forgetLink = vi.fn();
vi.mock('../study/groups', async (orig) => ({
  ...(await orig<typeof import('../study/groups')>()),
  peekLink: vi.fn(async () => { throw new Error('sin red'); }),
  forgetLink,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('JoinView (B14)', () => {
  it('si el enlace falla al abrirse, se olvida para no volver a él en bucle', async () => {
    const { JoinView } = await import('./Groups');
    const host = document.createElement('div');
    await act(async () => { createRoot(host).render(<JoinView token="abc" />); });
    expect(forgetLink).toHaveBeenCalled();
    expect(host.textContent).toContain('sin red');
  });
});
