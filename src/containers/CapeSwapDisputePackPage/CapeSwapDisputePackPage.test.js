import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import ProtectionQueue from '../CapeSwapReviewPage/ProtectionQueue';
import CapeSwapDisputePackPage from './CapeSwapDisputePackPage';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '6b2782e7-bcc9-4f81-bb05-416f20661386';
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => ({ id: '6b2782e7-bcc9-4f81-bb05-416f20661386' }),
}));

const pack = {
  ok: true,
  title: 'LEGO 76178 Daily Bugle',
  dispute: {
    id: 'dp_1',
    stage: 'answer',
    frozen: true,
    reason: 'product_not_received',
    amount: 36500,
    currency: 'USD',
    dueBy: '2026-12-28T12:00:00.000Z',
    payoutHeld: true,
    sent: null,
    nextTimer: { does: 'refund', at: '2027-02-19T12:00:00.000Z' },
  },
  record: { source: 'record', entries: 9, intact: true },
  texts: { product_description: 'LEGO 76178 Daily Bugle' },
  files: [{ name: 'receipt', title: 'Order and listing', pages: 2, bytes: 20480 }],
  leftOut: 0,
  canSend: true,
};

let calls;
const answerWith = answers => {
  calls = [];
  window.fetch = jest.fn((url, options) => {
    calls.push({ url: `${url}`, body: options?.body ? JSON.parse(options.body) : null });
    const key = Object.keys(answers).find(k => `${url}`.includes(k));
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(answers[key]) });
  });
};
const on = extra => ({
  capeswapProtection: { protection: { on: { chargebacks: true, ...extra }, numbers: {} } },
});

// The test messages show each text's id
describe('CapeSwapDisputePackPage', () => {
  it('shows the pack, and what the order does by itself next', async () => {
    answerWith({ '/dispute?': pack });
    render(<CapeSwapDisputePackPage />);
    expect(await screen.findByText('CapeSwapProtection.pack.recordIntact')).toBeInTheDocument();
    expect(screen.getByText('CapeSwapProtection.pack.timer.refund')).toBeInTheDocument();
    expect(screen.getByText(/Order and listing/)).toHaveAttribute(
      'href',
      expect.stringContaining(`dispute-file?transactionId=${TX}&name=receipt`)
    );
  });

  it('sends to the bank only after a second yes', async () => {
    answerWith({ '/dispute-send': { ok: true, sent: {} }, '/dispute?': pack });
    render(<CapeSwapDisputePackPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('CapeSwapProtection.pack.submit'));
    expect(calls.some(c => c.url.includes('dispute-send'))).toBe(false);
    await user.click(screen.getByText('CapeSwapProtection.pack.sureYes'));
    await waitFor(() =>
      expect(calls.find(c => c.url.includes('dispute-send')).body).toEqual({
        transactionId: TX,
        submit: true,
      })
    );
  });

  it('has no send button without the Stripe key', async () => {
    answerWith({ '/dispute?': { ...pack, canSend: false } });
    render(<CapeSwapDisputePackPage />);
    expect(await screen.findByText('CapeSwapProtection.pack.noKey')).toBeInTheDocument();
    expect(screen.queryByText('CapeSwapProtection.pack.submit')).not.toBeInTheDocument();
  });
});

describe('ProtectionQueue on the admin page', () => {
  it('lists disputes, weights and stamps', async () => {
    answerWith({
      '/admin/protection': {
        ok: true,
        disputes: [
          { id: 'dp_1', transactionId: TX, title: 'Daily Bugle', stage: 'answer', amount: 36500 },
          { id: 'dp_2', transactionId: null, stage: 'answer', amount: 100 },
        ],
        weights: [
          {
            id: TX,
            title: 'Daily Bugle',
            weightAudit: { flag: 'WEIGHT_MISMATCH', outboundOz: 42, returnOz: 20, diffOz: -22 },
          },
        ],
        stamps: [],
      },
    });
    render(<ProtectionQueue />, { initialState: on() });
    expect(await screen.findByText('CapeSwapProtection.admin.openPack')).toBeInTheDocument();
    expect(screen.getByText('CapeSwapProtection.admin.noOrder')).toBeInTheDocument();
    expect(screen.getByText('CapeSwapProtection.order.weight.title')).toBeInTheDocument();
    expect(screen.getByText('CapeSwapProtection.admin.noStamps')).toBeInTheDocument();
  });

  it('is not there while the parts are off', () => {
    answerWith({});
    render(<ProtectionQueue />, { initialState: on({ chargebacks: false }) });
    expect(screen.queryByText('CapeSwapProtection.admin.title')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
