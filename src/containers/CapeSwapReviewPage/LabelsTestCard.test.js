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

describe('Admin: extra carrier charges (seller pays, Build 5)', () => {
  const server = (extraAnswers = []) => {
    const answers = [...extraAnswers];
    return jest.fn(path =>
      `${path}`.includes('/status')
        ? answer({ on: true, reason: null, trackingAddress: true, deductionOn: true })
        : answers.shift()
    );
  };
  const bodyOf = call => JSON.parse(call[1].body);
  const extraCalls = () =>
    window.fetch.mock.calls.filter(c => `${c[0]}`.includes('/labels/extra-charge'));

  it('is not there while the payout deduction is off', async () => {
    window.fetch = jest.fn(() => answer({ on: true, reason: null, deductionOn: false }));
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: true } } });
    expect(await screen.findByText(/CapeSwap labels are on/)).toBeInTheDocument();
    expect(screen.queryByText('CapeSwap labels: extra carrier charges')).not.toBeInTheDocument();
  });

  it('adds a charge from the bill, lists it, and removes it', async () => {
    const charge = {
      id: 'abc123def456',
      cents: 410,
      note: 'Box was 3 lb',
      at: '2026-12-16T10:00:00.000Z',
    };
    window.fetch = server([
      answer({ extras: [charge], labelCents: 969 }),
      answer({ extras: [], labelCents: 969 }),
    ]);
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: true } } });
    expect(await screen.findByText('CapeSwap labels: extra carrier charges')).toBeInTheDocument();

    const orderFields = screen.getAllByLabelText('Order link or ID');
    await userEvent.type(orderFields[1], `https://example.com/sale/${TX}`);
    await userEvent.type(screen.getByLabelText('Extra charge from the bill ($)'), '$4.10');
    await userEvent.type(screen.getByLabelText('Note for the seller'), 'Box was 3 lb');
    await userEvent.click(screen.getByRole('button', { name: 'Add charge' }));

    expect(
      await screen.findByText("Added. It comes out of the seller's next sale.")
    ).toBeInTheDocument();
    expect(bodyOf(extraCalls()[0])).toEqual({
      transactionId: TX,
      action: 'add',
      cents: 410,
      note: 'Box was 3 lb',
    });
    expect(screen.getByText('Label $9.69. Extra charges $4.10.')).toBeInTheDocument();
    expect(screen.getByText(/\$4\.10, added Dec 16\. Box was 3 lb/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Removed.')).toBeInTheDocument();
    expect(bodyOf(extraCalls()[1])).toEqual({
      transactionId: TX,
      action: 'remove',
      id: 'abc123def456',
    });
    expect(screen.getByText("No extra charges on this order's label.")).toBeInTheDocument();
  });

  it('asks for an amount it can read before sending anything', async () => {
    window.fetch = server();
    render(<LabelsTestCard />, { messages, initialState: { capeswapLabels: { on: true } } });
    await screen.findByText('CapeSwap labels: extra carrier charges');
    await userEvent.type(screen.getAllByLabelText('Order link or ID')[1], TX);
    await userEvent.type(screen.getByLabelText('Extra charge from the bill ($)'), '4.1.0');
    await userEvent.click(screen.getByRole('button', { name: 'Add charge' }));
    expect(
      screen.getByText('Type the amount from the bill, like 4.10 (up to $1,000).')
    ).toBeInTheDocument();
    expect(extraCalls()).toHaveLength(0);
  });
});
