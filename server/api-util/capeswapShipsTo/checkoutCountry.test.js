const { assertShipsToAddress } = require('./checkoutCountry');

const listing = publicData => ({ attributes: { publicData } });
const to = (country, deliveryMethod = 'shipping') => ({
  deliveryMethod,
  shippingDetails: { name: 'Sam', address: { line1: '1 Main St', country } },
});
const ON = {};

describe('Ships to my country (22 features, 12): the country of an order', () => {
  it('lets an order go to the United States', () => {
    expect(() => assertShipsToAddress(listing({}), to('US'), { env: ON })).not.toThrow();
    // Lower case from a hand-made request is the same country
    expect(() => assertShipsToAddress(listing({}), to('us'), { env: ON })).not.toThrow();
  });

  it('refuses Canada and other countries, even for a listing that picked them earlier (US-only launch rule)', () => {
    const refused = (publicData, country) => {
      try {
        assertShipsToAddress(listing(publicData), to(country), { env: ON });
        return false;
      } catch (e) {
        return e.status === 400;
      }
    };
    expect(refused({ shipsTo: 'us-canada' }, 'CA')).toBe(true);
    expect(refused({ shipsTo: 'us-canada' }, 'ca')).toBe(true);
    expect(refused({ shipsTo: 'worldwide' }, 'DE')).toBe(true);
    expect(refused({ shipsTo: 'worldwide' }, 'US')).toBe(false);
  });

  it('refuses a country the listing does not ship to', () => {
    const refuse = (publicData, country) => {
      try {
        assertShipsToAddress(listing(publicData), to(country), { env: ON });
        return null;
      } catch (e) {
        return e;
      }
    };
    // A listing that says nothing ships within the United States only
    expect(refuse({}, 'CA')).toMatchObject({
      status: 400,
      statusText: 'capeswap-ships-to-country',
      data: { capeswapShipsToError: 'country' },
    });
    expect(refuse({ shipsTo: 'us-only' }, 'DE')).not.toBeNull();
    expect(refuse({ shipsTo: 'us-canada' }, 'MX')).not.toBeNull();
    expect(refuse({ shipsTo: 'worldwide' }, 'not-a-country')).not.toBeNull();
  });

  it('counts an older "ships internationally: yes" as the United States only too', () => {
    expect(() =>
      assertShipsToAddress(listing({ shipsInternationally: 'yes' }), to('JP'), { env: ON })
    ).toThrow();
    expect(() =>
      assertShipsToAddress(listing({ shipsInternationally: 'yes' }), to('US'), { env: ON })
    ).not.toThrow();
  });

  it('passes a request with no address yet, and an order that is picked up', () => {
    expect(() => assertShipsToAddress(listing({}), {}, { env: ON })).not.toThrow();
    expect(() => assertShipsToAddress(listing({}), undefined, { env: ON })).not.toThrow();
    expect(() =>
      assertShipsToAddress(listing({}), { deliveryMethod: 'shipping' }, { env: ON })
    ).not.toThrow();
    expect(() => assertShipsToAddress(listing({}), to('CA', 'pickup'), { env: ON })).not.toThrow();
  });

  it('checks nothing while the feature is off', () => {
    expect(() =>
      assertShipsToAddress(listing({}), to('CA'), { env: { FEATURE_SHIPS_TO_ENABLED: 'false' } })
    ).not.toThrow();
  });
});
