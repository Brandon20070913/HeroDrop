import React, { act } from 'react';
import '@testing-library/jest-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import { createReview, createUser } from '../../util/testData';
import { TestProvider } from '../../util/testHelpers';
import Reviews from '../../components/Reviews/Reviews';

import ProfileReviews from './ProfileReviews';

// 8:30 PM on November 30 in California is already December 1 on the server's clock (UTC)
const EVENING_IN_THE_US = new Date('2026-12-01T04:30:00.000Z');

const reviews = [
  // A buyer's review of the seller ("Matched the listing" when review answers are on)
  createReview(
    'review-of-seller',
    { createdAt: EVENING_IN_THE_US, type: 'ofProvider', rating: 5, content: 'Great' },
    { author: createUser('buyer-1') }
  ),
  // The seller's review of a buyer (always with stars)
  createReview(
    'review-of-buyer',
    { createdAt: EVENING_IN_THE_US, type: 'ofCustomer', rating: 4, content: 'Paid fast' },
    { author: createUser('seller-1') }
  ),
];

// Every date format that names no time zone takes the clock's: here the clock of the server
// (UTC) or of a browser in the US. This stands in for the machine's own time zone, which a
// test cannot change while it runs.
const RealDateTimeFormat = Intl.DateTimeFormat;
const setClockTo = timeZone => {
  const DateTimeFormat = function(locales, options) {
    return new RealDateTimeFormat(locales, { ...options, timeZone: options?.timeZone || timeZone });
  };
  DateTimeFormat.prototype = RealDateTimeFormat.prototype;
  DateTimeFormat.supportedLocalesOf = RealDateTimeFormat.supportedLocalesOf;
  Intl.DateTimeFormat = DateTimeFormat;
};

const PARTS = {
  'the profile page reviews': () => (
    <TestProvider>
      <ProfileReviews user={createUser('seller-1')} reviews={reviews} />
    </TestProvider>
  ),
  'the item page reviews': () => (
    <TestProvider>
      <Reviews reviews={reviews} />
    </TestProvider>
  ),
};

// The server draws every page in UTC. A browser in the US first draws the same part again, and
// that draw must match the server's, or React throws the server's page away and draws it again
// (errors 418 and 425 in the browser console).
describe('Review dates when the page wakes up in a US browser', () => {
  let complaints;
  let consoleError;
  beforeEach(() => {
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
  });
  afterEach(() => {
    Intl.DateTimeFormat = RealDateTimeFormat;
    consoleError.mockRestore();
  });

  const cases = Object.keys(PARTS).flatMap(part =>
    ['America/Los_Angeles', 'America/New_York', 'Pacific/Honolulu'].map(zone => [part, zone])
  );

  it.each(cases)('keeps the server’s draw of %s in %s', async (part, browserZone) => {
    setClockTo('UTC');
    const container = document.createElement('div');
    container.innerHTML = renderToString(PARTS[part]());
    document.body.appendChild(container);
    const serverList = container.querySelector('ul');

    setClockTo(browserZone);
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, PARTS[part](), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });

    expect(recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very list the server drew is still there: nothing was drawn again
    expect(container.querySelector('ul')).toBe(serverList);
    // The date of an evening review is its day in the US, not the server's next day
    const text = container.textContent;
    expect(text).toContain(part.includes('profile') ? 'November 30, 2026' : 'November 2026');
    expect(text).not.toContain('December');

    act(() => root.unmount());
    container.remove();
  });
});
