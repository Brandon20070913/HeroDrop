/**
 * Tests only: fails when a private note is written where everyone can read it. Sharetribe shows
 * metadata and publicData to anyone, signed in or not.
 */
const { PUBLIC_PARTS, SEALED_PREFIX } = require('./listingNotes');
const { CHECK_PREFIX, NOTES } = require('./memberNotes');

const PUBLIC_PLACES = ['metadata', 'publicData'];

const shownIn = body =>
  PUBLIC_PLACES.reduce(
    (all, place) => [
      ...all,
      ...Object.entries(body[place] || {}).filter(([, v]) => v !== null && v !== undefined),
    ],
    []
  );

/**
 * @param {Object} body what is sent to users/update_profile
 * @param {Array<string|RegExp>?} words that may not be anywhere in the public part
 */
const expectMemberNotesPrivate = (body, words = []) => {
  const shown = shownIn(body);
  Object.keys(NOTES).forEach(key => expect(shown.map(([k]) => k)).not.toContain(key));
  shown
    .filter(([key]) => key.startsWith(CHECK_PREFIX))
    .forEach(([key, value]) => {
      // The name says nothing about the note, and neither does the code
      expect(key).toMatch(/^capeswapCheck[0-9a-f]{16}$/);
      expect(value).toMatch(/^[0-9a-f]{64}$/);
    });
  // Link requests: only what the team approved is public
  const links = shown.find(([key]) => key === 'capeswapLinks')?.[1] || {};
  Object.values(links).forEach(link => {
    expect(link.status).toBe('approved');
    expect(['handle', 'url', 'status']).toEqual(expect.arrayContaining(Object.keys(link)));
  });
  words.forEach(word => expect(JSON.stringify(shown)).not.toMatch(word));
};

/**
 * @param {Object} body what is sent to Sharetribe for listings/update
 * @param {Array<string|RegExp>?} words that may not be anywhere in the public part
 */
const expectListingNotesPrivate = (body, words = []) => {
  const allowed = {
    capeswapReview: ['state', 'closedByReview', 'flags'],
    editionReview: ['status', 'closedByReview', 'kind'],
    certReview: ['status', 'closedByReview'],
    photoProofPending: ['imageId'],
  };
  shownIn(body).forEach(([key, value]) => {
    if (key in PUBLIC_PARTS) {
      expect(allowed[key] || []).toEqual(expect.arrayContaining(Object.keys(value)));
      if (value.flags) {
        expect(value.flags).toEqual([{ kind: 'low-price' }]);
      }
      if (value.kind) {
        expect(value.kind).toBe('history');
      }
    }
    if (key.startsWith(SEALED_PREFIX)) {
      expect(key).toMatch(/^capeswapNote[0-9a-f]{16}$/);
      expect(value).toMatch(/^v1(\.[A-Za-z0-9+/=]+){3}$/);
    }
  });
  words.forEach(word => expect(JSON.stringify(shownIn(body))).not.toMatch(word));
};

module.exports = { expectListingNotesPrivate, expectMemberNotesPrivate };
