import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { certHoldOf } from '../../util/capeswapReview';

import messages from '../../translations/en.json';
import FirstsQueues from './FirstsQueues';

const { screen, userEvent, waitFor } = testingLibrary;

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const block = (id, title) => ({
  id,
  title,
  state: 'closed',
  authorName: 'Pat',
  gradingCompany: 'cgc',
  certNumber: '4363925001',
  photos: [],
});
const answer = body => ({ ok: true, status: 200, json: async () => body });

afterEach(() => {
  delete window.fetch;
});

describe('Launch basics, Build 2: Certificate duplicates on /admin/review', () => {
  it('shows the held listing next to the other one, and rejects with a reason', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async url =>
      url.includes('/decide')
        ? answer({ ok: true })
        : answer({
            ok: true,
            on: ['certs'],
            certs: [
              {
                id: A,
                at: '2026-12-13T10:00:00.000Z',
                listing: block(A, 'X-Men #1 CGC 9.8'),
                other: block(B, 'X-Men #1 slab'),
              },
            ],
          })
    );
    render(<FirstsQueues />, { messages });
    expect(await screen.findByText('Certificate duplicates (1)')).toBeInTheDocument();
    expect(screen.getByText('This listing (closed for now)')).toBeInTheDocument();
    expect(screen.getByText('The other listing')).toBeInTheDocument();
    expect(screen.getAllByText(/CGC certificate 4363925001/)).toHaveLength(2);

    await user.type(screen.getByLabelText('Reason for the seller (if you reject)'), 'Same slab');
    await user.click(screen.getByRole('button', { name: 'Reject: keep it closed' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({
      queue: 'certs',
      id: A,
      action: 'reject',
      reason: 'Same slab',
    });
  });
});

describe('certHoldOf (what the seller sees on a held listing)', () => {
  it('is waiting, or kept closed with the reason, and nothing otherwise', () => {
    expect(certHoldOf({ certReview: { status: 'pending' } })).toEqual({
      status: 'pending',
      reason: '',
    });
    expect(certHoldOf({ certReview: { status: 'rejected', reason: 'Same slab' } })).toEqual({
      status: 'rejected',
      reason: 'Same slab',
    });
    expect(
      certHoldOf({ certReview: { status: 'rejected' } }, { certReviewReason: 'Same slab' })
    ).toEqual({ status: 'rejected', reason: 'Same slab' });
    expect(certHoldOf({ certReview: { status: 'approved' } })).toBe(null);
    expect(certHoldOf({})).toBe(null);
    expect(certHoldOf(null)).toBe(null);
  });
});
