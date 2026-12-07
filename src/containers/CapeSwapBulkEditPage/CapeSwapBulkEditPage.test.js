import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchAiFeatures } from '../../util/capeswapAi';
import { getJson, postJson } from '../../util/capeswapOneTap';

import CapeSwapBulkEditPage from './CapeSwapBulkEditPage';
import { sideText } from './bulkEditText';

jest.mock('../../util/capeswapAi', () => ({
  ...jest.requireActual('../../util/capeswapAi'),
  fetchAiFeatures: jest.fn(),
}));
jest.mock('../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../util/capeswapOneTap'),
  getJson: jest.fn(),
  postJson: jest.fn(),
}));
jest.mock('../../containers/TopbarContainer/TopbarContainer', () => () => null);
jest.mock('../../containers/FooterContainer/FooterContainer', () => () => null);

const { screen, waitFor, userEvent } = testingLibrary;

const fakeIntl = { formatMessage: ({ id }) => id, formatNumber: n => `${n}` };

const CHANGES = [
  {
    id: 'a',
    title: 'Black Series Boba Fett',
    kind: 'price-percent',
    before: { amount: 5000, currency: 'USD' },
    after: { amount: 4500, currency: 'USD' },
  },
];

describe('Edit many listings', () => {
  it('words shipping and status changes', () => {
    const shipping = {
      kind: 'set-shipping',
      before: { amount: null, currency: 'USD', enabled: false },
      after: { amount: 0, currency: 'USD', enabled: true },
    };
    expect(sideText(shipping, 'before', fakeIntl)).toBe('HeroDrop.bulkEdit.value.noShipping');
    expect(sideText(shipping, 'after', fakeIntl)).toBe('HeroDrop.bulkEdit.value.freeShipping');
    expect(sideText({ kind: 'close', before: 'published' }, 'before', fakeIntl)).toBe(
      'HeroDrop.bulkEdit.value.live'
    );
  });

  it('shows every change first, applies only after Apply, then offers Undo', async () => {
    fetchAiFeatures.mockResolvedValue({ bulkEdit: true });
    getJson.mockResolvedValue({ ok: true, run: null });
    postJson.mockImplementation(path =>
      Promise.resolve(
        path === '/api/ai/bulk-edit/preview'
          ? {
              ok: true,
              plan: { which: {}, action: {} },
              changes: CHANGES,
              skipped: [],
              soldOrLocked: 1,
            }
          : { ok: true, runId: '0123456789abcdef', changed: 1, failed: [] }
      )
    );
    render(<CapeSwapBulkEditPage />);
    const box = await screen.findByLabelText('HeroDrop.bulkEdit.sentenceLabel');
    await userEvent.type(box, 'lower all my Star Wars figures by 10%');
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.bulkEdit.show' }));
    await waitFor(() => expect(screen.getByText('Black Series Boba Fett')).toBeInTheDocument());
    expect(postJson).toHaveBeenCalledTimes(1);

    getJson.mockResolvedValue({
      ok: true,
      run: {
        runId: '0123456789abcdef',
        at: '2026-12-07T20:00:00Z',
        kind: 'price-percent',
        count: 1,
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.bulkEdit.apply' }));
    expect(postJson).toHaveBeenLastCalledWith('/api/ai/bulk-edit/apply', {
      plan: { which: {}, action: {} },
      listingIds: ['a'],
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'HeroDrop.bulkEdit.undo.button' })
      ).toBeInTheDocument()
    );
  });

  it('says so when it is off, and has no form', async () => {
    fetchAiFeatures.mockResolvedValue({ bulkEdit: false });
    getJson.mockResolvedValue({ ok: true, run: null });
    render(<CapeSwapBulkEditPage />);
    await waitFor(() => expect(screen.getByText('HeroDrop.bulkEdit.off')).toBeInTheDocument());
    expect(screen.queryByLabelText('HeroDrop.bulkEdit.sentenceLabel')).toBe(null);
  });
});
