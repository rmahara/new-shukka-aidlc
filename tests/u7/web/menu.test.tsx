import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ME_USER, fakeServer, renderAt, resetFetch } from './support.tsx';

afterEach(() => {
  cleanup();
  resetFetch();
});

describe('メニューから S-5 へ', () => {
  it('メニューに「単位量計量印字記録」の項目があり、押せる（メニューの項目は変えない）', async () => {
    fakeServer(ME_USER, {});
    renderAt('/');
    const item = await screen.findByTestId('menu-item-unit-weighing');
    expect(item).toBeEnabled();
  });
});
