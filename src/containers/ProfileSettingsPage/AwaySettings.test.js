import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { resetAwayForTests } from '../../util/capeswapAway';

import AwaySettings from './AwaySettings';

const { screen, userEvent, waitFor } = testingLibrary;

const userWith = publicData => ({
  id: { uuid: 'user-1' },
  type: 'currentUser',
  attributes: { profile: { publicData } },
});

const answer = body => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

describe('AwaySettings (fix #34)', () => {
  const realFetch = window.fetch;
  let posts;
  beforeEach(() => {
    resetAwayForTests();
    posts = [];
  });
  afterEach(() => {
    window.fetch = realFetch;
  });

  it("shows nothing while away mode isn't on for the site", async () => {
    window.fetch = jest.fn(() => answer({ ok: true, available: false }));
    render(<AwaySettings currentUser={userWith({})} />);
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(screen.queryByText('HeroDrop.away.title')).toBeNull();
  });

  it('turns on with a date, and tells how many listings closed', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn((url, options) => {
      if (options?.method === 'POST') {
        posts.push({ url, body: JSON.parse(options.body) });
        return answer({ ok: true, closed: 3, failed: 0 });
      }
      return answer({ ok: true, available: true });
    });
    render(<AwaySettings currentUser={userWith({})} />);
    const input = await screen.findByLabelText('HeroDrop.away.dateLabel');
    const button = screen.getByRole('button', { name: 'HeroDrop.away.turnOn' });
    expect(button).toBeDisabled();

    const { min } = require('../../util/capeswapAway').awayDateBounds();
    await user.type(input, min);
    expect(button).toBeEnabled();
    await user.click(button);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].url).toMatch(/\/api\/capeswap\/away\/on$/);
    expect(posts[0].body.until).toBe(min);
    expect(typeof posts[0].body.reopenAt).toBe('string');
    expect(await screen.findByRole('status')).toHaveTextContent('HeroDrop.away.onDone');
  });

  it('offers "I\'m back" while away', async () => {
    window.fetch = jest.fn(() => answer({ ok: true, available: true }));
    const later = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const until = later.toISOString().slice(0, 10);
    render(
      <AwaySettings
        currentUser={userWith({ awayUntil: until, awayReopenAt: later.toISOString() })}
      />
    );
    expect(await screen.findByRole('button', { name: 'HeroDrop.away.turnOff' })).toBeEnabled();
    expect(screen.getByText('HeroDrop.away.isAway')).toBeInTheDocument();
  });
});
