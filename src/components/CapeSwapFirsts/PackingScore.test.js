import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import { PackingBadge, PackingScore } from './PackingScore';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';
const transitions = [
  { transition: 'transition/confirm-payment', createdAt: '2026-12-01T10:00:00Z' },
  { transition: 'transition/mark-delivered', createdAt: '2026-12-03T10:00:00Z' },
  { transition: 'transition/mark-received', createdAt: '2026-12-04T10:00:00Z' },
];
const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-08T15:00:00Z'), advanceTimers: true });
});
afterEach(() => {
  jest.useRealTimers();
  delete window.fetch;
});

const renderScore = (props = {}, options = {}) =>
  render(
    <PackingScore
      transactionId={TX}
      transactionRole="customer"
      transitions={transitions}
      deliveryMethod="shipping"
      metadata={{}}
      {...props}
    />,
    { messages, ...options }
  );

describe('Packing Score (15) on the order page', () => {
  it('asks the buyer with 5 boxes, saves one tap, then offers the chips', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() =>
        answer({
          packingScore: {
            score: 4,
            chips: [],
            ratedAt: '2026-12-08T15:00:00.000Z',
            changedAt: '2026-12-08T15:00:00.000Z',
          },
        })
      )
      .mockImplementationOnce(() =>
        answer({
          packingScore: {
            score: 4,
            chips: ['double-boxed'],
            ratedAt: '2026-12-08T15:00:00.000Z',
            changedAt: '2026-12-08T15:01:00.000Z',
          },
        })
      );
    renderScore();
    expect(screen.getByRole('heading', { name: 'How was the packing?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Double boxed' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '4 boxes out of 5' }));
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({
      transactionId: TX,
      score: 4,
      chips: [],
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Thanks. You can change this until Tue, Dec 15.'
    );
    expect(screen.getByRole('button', { name: '4 boxes out of 5' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await user.click(screen.getByRole('button', { name: 'Double boxed' }));
    expect(JSON.parse(window.fetch.mock.calls[1][1].body).chips).toEqual(['double-boxed']);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Double boxed' })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    );
  });

  it('after 7 days it shows the rating without changing it', () => {
    const metadata = {
      packingScore: {
        score: 2,
        chips: ['box-crushed'],
        ratedAt: '2026-11-30T10:00:00Z',
        changedAt: '2026-11-30T10:00:00Z',
      },
    };
    renderScore({ metadata });
    expect(screen.getByText('You rated the packing 2 out of 5.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2 boxes out of 5' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Box arrived crushed' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Double boxed' })).not.toBeInTheDocument();
  });

  it('not for the seller, not for pickup, not before it arrived, and not while switched off', () => {
    const cases = [
      renderScore({ transactionRole: 'provider' }),
      renderScore({ deliveryMethod: 'pickup' }),
      renderScore({ transitions: transitions.slice(0, 1) }),
      renderScore({}, { initialState: { capeswapFirsts: { switches: { packingScore: false } } } }),
    ];
    cases.forEach(({ container }) => expect(container).toBeEmptyDOMElement());
  });
});

describe('Packing Score (15): the seller’s line', () => {
  const seller = packingScore => ({ attributes: { profile: { metadata: { packingScore } } } });

  it('"Packs like a pro · 4.9", "Packing 4.1 (12 ratings)", nothing before 3 ratings', () => {
    const pro = render(<PackingBadge user={seller({ avg: 4.93, count: 40 })} />, { messages });
    expect(pro.container).toHaveTextContent('Packs like a pro · 4.9');
    const plain = render(<PackingBadge user={seller({ avg: 4.12, count: 12 })} />, { messages });
    expect(plain.container).toHaveTextContent('Packing 4.1 (12 ratings)');
    const few = render(<PackingBadge user={seller({ avg: 5, count: 2 })} />, { messages });
    expect(few.container).toBeEmptyDOMElement();
    const off = render(<PackingBadge user={seller({ avg: 5, count: 9 })} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { packingScore: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
