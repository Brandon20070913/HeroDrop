import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import FirstsQueues from './FirstsQueues';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000e1';
const listing = { id: '00000000-0000-4000-8000-0000000000a1', title: 'Hero 1/6', state: 'closed' };
const answer = body => ({ ok: true, status: 200, json: async () => body });

afterEach(() => {
  delete window.fetch;
});

describe('FirstsQueues: Returns (16)', () => {
  it('shows a claim waiting for the return decision, and approves it as a return', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async url =>
      url.includes('/decide')
        ? answer({ ok: true })
        : answer({
            ok: true,
            on: ['returns'],
            returns: [
              {
                id: TX,
                kind: 'approve',
                at: '2026-12-08T12:00:00.000Z',
                listing,
                spots: [{ name: 'Base number' }, { name: 'Left boot scuff' }],
              },
            ],
          })
    );
    render(<FirstsQueues />, { messages });
    expect(await screen.findByText('Returns (1)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hero 1/6' })).toBeInTheDocument();
    expect(screen.getByText(/Base number · Left boot scuff/)).toBeInTheDocument();
    // The seller's close-ups aren't shown before the return comes back
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve the return' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(3));
    const [, options] = window.fetch.mock.calls[1];
    expect(JSON.parse(options.body)).toEqual({
      queue: 'returns',
      id: TX,
      action: 'approve',
    });
  });

  it('shows a mismatch with both photos of each spot side by side', async () => {
    window.fetch = jest.fn(async () =>
      answer({
        ok: true,
        on: ['returns'],
        returns: [
          {
            id: TX,
            kind: 'mismatch',
            at: '2026-12-08T12:00:00.000Z',
            listing,
            reason: 'No scuff on the boot',
            spots: [{ name: 'Base number', sellerUrl: 'https://s/1', buyerUrl: 'https://s/2' }],
          },
        ],
      })
    );
    render(<FirstsQueues />, { messages });
    expect(await screen.findByText(/No scuff on the boot/)).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('shows nothing while the queues are off', async () => {
    window.fetch = jest.fn(async () => answer({ ok: true, on: [] }));
    const { container } = render(<FirstsQueues />, { messages });
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
