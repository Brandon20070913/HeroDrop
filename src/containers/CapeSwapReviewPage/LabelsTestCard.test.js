import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import LabelsTestCard from './LabelsTestCard';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

afterEach(() => {
  delete window.fetch;
});

describe('Admin: CapeSwap labels (test mode)', () => {
  it('asks nothing and shows nothing while CapeSwap labels are off', () => {
    window.fetch = jest.fn();
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: false } } });
    expect(screen.queryByText('CapeSwap labels (test mode)')).not.toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('says what to fix when labels are on but not ready', async () => {
    window.fetch = jest.fn(() =>
      answer({
        on: false,
        reason: 'no-key',
        fix: 'Add the test key to the SHIPPO_API_TOKEN setting.',
      })
    );
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: true } } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'CapeSwap labels are switched on but not ready. Add the test key to the SHIPPO_API_TOKEN setting.'
    );
  });

  it('sends test tracking for an order link', async () => {
    window.fetch = jest.fn(path =>
      `${path}`.includes('/status')
        ? answer({ on: true, reason: null, trackingAddress: false })
        : answer({ tracking: { status: 'DELIVERED' } })
    );
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: true } } });
    expect(
      await screen.findByText(/CapeSwap labels are on, with a test key\./)
    ).toBeInTheDocument();
    expect(screen.getByText(/isn't set yet/)).toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText('Order link or ID'),
      `https://example.com/sale/${TX}`
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Delivered.' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send test tracking' }));
    await waitFor(() =>
      expect(screen.getByText('Saved on the order: Delivered.')).toBeInTheDocument()
    );
    const sent = window.fetch.mock.calls.find(c => `${c[0]}`.includes('test-tracking'));
    expect(JSON.parse(sent[1].body)).toEqual({ transactionId: TX, status: 'DELIVERED' });
  });
});
