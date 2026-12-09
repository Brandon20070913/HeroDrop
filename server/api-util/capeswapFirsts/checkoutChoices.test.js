const {
  cleanShipAfter,
  withCheckedChoices,
  protectorProtectedDataMaybe,
} = require('./checkoutChoices');

// Tue, Dec 8 2026, noon UTC
const now = Date.UTC(2026, 11, 8, 12);
const on = { now, env: {} };

describe('Pick Your Arrival (12): the server checks the "Ship after" day', () => {
  it('keeps a day the buyer could pick, with the words for the email', () => {
    expect(cleanShipAfter({ deliveryMethod: 'shipping', shipAfter: '2026-12-16' }, on)).toEqual({
      deliveryMethod: 'shipping',
      shipAfter: '2026-12-16',
      shipAfterLabel: 'Wed, Dec 16',
      shipByLabel: 'Mon, Dec 21',
    });
  });

  it("drops a day past the order's automatic cancel, today, or not a day at all", () => {
    // Dec 18 + 3 business days is Dec 23: too close to the cancel on Dec 22
    expect(cleanShipAfter({ shipAfter: '2026-12-18' }, on)).toEqual({});
    expect(cleanShipAfter({ shipAfter: '2026-12-06' }, on)).toEqual({});
    expect(cleanShipAfter({ shipAfter: '2026-02-30' }, on)).toEqual({});
    expect(cleanShipAfter({ shipAfter: 'tomorrow' }, on)).toEqual({});
  });

  it('allows for a buyer whose today is a day ahead (time zones)', () => {
    expect(cleanShipAfter({ shipAfter: '2026-12-17' }, on).shipAfter).toBe('2026-12-17');
  });

  it('never takes the email words from the browser', () => {
    expect(
      cleanShipAfter({ shipAfter: '2026-12-10', shipAfterLabel: 'Some other words' }, on)
    ).toEqual({
      shipAfter: '2026-12-10',
      shipAfterLabel: 'Thu, Dec 10',
      shipByLabel: 'Tue, Dec 15',
    });
    expect(cleanShipAfter({ shipAfterLabel: 'Some other words' }, on)).toEqual({});
    expect(cleanShipAfter({ shipByLabel: 'Some other words' }, on)).toEqual({});
  });

  it('drops the day while switched off, and leaves other orders alone', () => {
    const off = { now, env: { FIRSTS_PICK_ARRIVAL_ENABLED: 'false' } };
    expect(cleanShipAfter({ deliveryMethod: 'shipping', shipAfter: '2026-12-10' }, off)).toEqual({
      deliveryMethod: 'shipping',
    });
    const plain = { deliveryMethod: 'shipping' };
    expect(cleanShipAfter(plain, on)).toBe(plain);
    const body = { transition: 'transition/request-payment', params: { listingId: 'x' } };
    expect(withCheckedChoices(body, on)).toBe(body);
    expect(
      withCheckedChoices(
        { transition: 't', params: { listingId: 'x', protectedData: { shipAfter: 'x' } } },
        on
      )
    ).toEqual({ transition: 't', params: { listingId: 'x', protectedData: {} } });
  });
});

describe('Add a Protector (13): the protector type on the order', () => {
  const listing = { attributes: { publicData: { protectorType: 'top-loader' } } };
  const protectorLine = { code: 'line-item/protector', includeFor: ['customer', 'provider'] };

  it('is set by the server from the listing, on orders with a protector line', () => {
    expect(
      protectorProtectedDataMaybe({ deliveryMethod: 'shipping' }, [protectorLine], listing)
    ).toEqual({ protectedData: { deliveryMethod: 'shipping', protectorType: 'top-loader' } });
    expect(protectorProtectedDataMaybe({ deliveryMethod: 'shipping' }, [], listing)).toEqual({});
  });

  it('is never taken from the browser', () => {
    expect(cleanShipAfter({ deliveryMethod: 'shipping', protectorType: 'x' }, on)).toEqual({
      deliveryMethod: 'shipping',
    });
  });
});
