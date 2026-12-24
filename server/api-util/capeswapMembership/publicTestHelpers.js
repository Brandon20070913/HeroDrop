/**
 * Tests only: fails when anything about a member's payment is written where everyone can read
 * it. Sharetribe shows a user's metadata and publicData to anyone, signed in or not.
 */

// Stripe's numbers: a short word, "_" and letters and digits (customers, subscriptions, invoices,
// charges, payments, cards, checkouts, refunds, prices, products, links)
const STRIPE_ID = /\b(cus|sub|si|in|ii|ch|py|pi|pm|card|src|seti|cs|re|price|prod|plink|evt|acct)_[A-Za-z0-9]{4,}/;
const PUBLIC_PLACES = ['metadata', 'publicData'];
// The only things about a membership that everyone may read
const ALLOWED = ['premium', 'gold', 'capeswapMembershipCheck'];

/**
 * @param {Object} body what is sent to users/update_profile
 */
const expectNoBillingInPublic = body => {
  PUBLIC_PLACES.forEach(place => {
    const shown = Object.entries(body[place] || {}).filter(([, value]) => value !== null);
    expect(JSON.stringify(shown)).not.toMatch(STRIPE_ID);
    // Prices, dates and the status have no such shape, so nothing else may be there at all
    expect(ALLOWED).toEqual(expect.arrayContaining(shown.map(([key]) => key)));
    shown.forEach(([key, value]) => {
      if (key === 'capeswapMembershipCheck') {
        expect(value).toEqual({
          record: expect.stringMatching(/^[0-9a-f]{64}$/),
          customers: value.customers.map(() => expect.stringMatching(/^[0-9a-f]{64}$/)),
        });
      } else {
        expect(typeof value).toBe('boolean');
      }
    });
  });
};

module.exports = { STRIPE_ID, expectNoBillingInPublic };
