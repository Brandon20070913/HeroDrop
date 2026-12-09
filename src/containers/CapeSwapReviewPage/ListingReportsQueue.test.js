import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import ListingReportsQueue from './ListingReportsQueue';

const { screen, userEvent, waitFor } = testingLibrary;

const LISTING = '00000000-0000-4000-8000-0000000000e1';
const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });

afterEach(() => {
  delete window.fetch;
});

describe('Reported listings queue (fix #42)', () => {
  it('shows the reasons and sends the decision', async () => {
    const user = userEvent.setup();
    const item = {
      listing: { id: LISTING, title: 'Doctor Doom figure', state: 'published', photos: [] },
      count: 3,
      people: 2,
      reasons: { counterfeit: 2, other: 1 },
      newestAt: '2026-12-08T10:00:00.000Z',
    };
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ items: [item] }))
      .mockImplementationOnce(() => answer({ closed: true }))
      .mockImplementationOnce(() => answer({ items: [] }));
    render(<ListingReportsQueue />, { messages });
    await waitFor(() => expect(screen.getByText('Reported listings')).toBeInTheDocument());
    expect(screen.getByText('Counterfeit (fake or bootleg)').closest('li')).toHaveTextContent(
      'Counterfeit (fake or bootleg) · 2'
    );
    expect(screen.getByText(/^3 reports from 2 members, newest Dec 8, 2026$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close listing' }));
    await waitFor(() => expect(screen.getByText('No reported listings.')).toBeInTheDocument());
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({
      listingId: LISTING,
      action: 'close',
    });
  });

  it('shows nothing to someone who is not an admin', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: false,
        status: 403,
        json: () => Promise.resolve({ ok: false, error: 'not-allowed' }),
      })
    );
    const { container } = render(<ListingReportsQueue />, { messages });
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
