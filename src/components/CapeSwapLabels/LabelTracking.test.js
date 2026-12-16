import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import LabelTracking from './LabelTracking';

const { screen, userEvent } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const LABEL = {
  labelId: 'lbl_1',
  carrier: 'usps',
  service: 'Priority Mail',
  trackingNumber: '9400100000000000000000',
  costCents: 845,
  test: true,
};

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

const renderTracking = ({
  labelsOn = true,
  metadata = { capeswapLabel: LABEL },
  isProvider = false,
  waitsToShip = false,
} = {}) =>
  render(
    <LabelTracking
      transactionId={{ uuid: TX }}
      metadata={metadata}
      isProvider={isProvider}
      waitsToShip={waitsToShip}
    />,
    { messages, initialState: { capeswapLabels: { on: labelsOn } } }
  );

afterEach(() => {
  delete window.fetch;
});

describe('CapeSwap label tracking (Build 5)', () => {
  it('is not there while CapeSwap labels are off, or without a label', () => {
    renderTracking({ labelsOn: false });
    expect(screen.queryByText('Label tracking')).not.toBeInTheDocument();
  });

  it('waits for the order to be marked shipped before the buyer sees it', () => {
    renderTracking({ waitsToShip: true });
    expect(screen.queryByText('Label tracking')).not.toBeInTheDocument();
  });

  it('shows the seller the label tracking before shipping', () => {
    renderTracking({ isProvider: true, waitsToShip: true });
    expect(screen.getByText('Label tracking')).toBeInTheDocument();
    expect(screen.getByText('No tracking update yet.')).toBeInTheDocument();
  });

  it('hides when the order was marked shipped with another number', () => {
    renderTracking({
      metadata: {
        capeswapLabel: LABEL,
        capeswapTracking: { carrier: 'ups', number: '1Z999AA10123456784' },
      },
    });
    expect(screen.queryByText('Label tracking')).not.toBeInTheDocument();
  });

  it('shows the delivered date to the buyer', () => {
    renderTracking({
      metadata: {
        capeswapLabel: LABEL,
        capeswapLabelTracking: {
          status: 'DELIVERED',
          statusDate: '2026-12-18T15:12:00.000Z',
          deliveredAt: '2026-12-18T15:12:00.000Z',
          updatedAt: '2026-12-18T15:30:00.000Z',
        },
      },
    });
    expect(screen.getByText('Delivered.')).toBeInTheDocument();
    expect(screen.getByText(/Delivered on Dec 18/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '9400100000000000000000' })).toHaveAttribute(
      'href',
      expect.stringContaining('usps.com')
    );
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });

  it('checks for an update only when tapped', async () => {
    window.fetch = jest.fn(() =>
      answer({
        tracking: {
          status: 'TRANSIT',
          statusDate: '2026-12-17T09:30:00.000Z',
          deliveredAt: null,
          updatedAt: '2026-12-18T20:00:00.000Z',
        },
      })
    );
    renderTracking();
    expect(window.fetch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Check for an update' }));
    expect(await screen.findByText('On its way.')).toBeInTheDocument();
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/labels/tracking');
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({ transactionId: TX });
  });

  it('marks test tracking as a test', () => {
    renderTracking({
      metadata: {
        capeswapLabel: LABEL,
        capeswapLabelTracking: { status: 'TRANSIT', testNumber: 'SHIPPO_TRANSIT' },
      },
    });
    expect(
      screen.getByText(/Test tracking: this status comes from a test number/)
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shippo/i);
  });
});
