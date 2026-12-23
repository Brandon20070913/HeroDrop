const { createInterest } = require('./index');

const id = n => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const LEGO = id(1);
const COMIC = id(2);
const SELLER = id(10);
const ANA = id(11);
const BEN = id(12);

const memberOf = (userId, { favorites, cart, ...attributes } = {}) => ({
  id: userId,
  attributes: { ...attributes, profile: { privateData: { favorites, cart } } },
});

const setUp = ({ state = 'published' } = {}) => {
  let time = Date.parse('2026-12-24T12:00:00Z');
  const client = {
    get: jest.fn(async (path, query) => ({
      data: {
        id: query.id,
        attributes: { state },
        relationships: { author: { data: { id: SELLER, type: 'user' } } },
      },
    })),
  };
  const interest = createInterest({ getClient: () => client, now: () => time });
  return { client, interest, now: () => time, wait: ms => (time += ms) };
};

describe('hearts and carts totals (finding 17)', () => {
  it('has no answer before the first full read', async () => {
    const { interest } = setUp();
    interest.setPerson(memberOf(ANA, { favorites: [LEGO] }));
    expect(await interest.totalsOf(LEGO)).toBeNull();
  });

  it('counts each member once per listing, and not the seller', async () => {
    const { interest, now } = setUp();
    interest.setEveryone(
      [
        memberOf(SELLER, { favorites: [LEGO], cart: [LEGO] }),
        memberOf(ANA, { favorites: [LEGO, LEGO.toUpperCase(), COMIC], cart: [LEGO] }),
        memberOf(BEN, { favorites: [LEGO, 'not-an-id', null] }),
      ],
      now()
    );
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 2, carts: 1 });
    expect(await interest.totalsOf(COMIC)).toEqual({ hearts: 1, carts: 0 });
  });

  it('leaves out banned and deleted accounts', async () => {
    const { interest, now } = setUp();
    interest.setEveryone(
      [
        memberOf(ANA, { favorites: [LEGO], banned: true }),
        memberOf(BEN, { favorites: [LEGO], deleted: true }),
      ],
      now()
    );
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 0, carts: 0 });
  });

  it('goes up and down when a member’s own lists change', async () => {
    const { interest, now } = setUp();
    interest.setEveryone([memberOf(ANA, { favorites: [LEGO], cart: [LEGO] })], now());
    interest.setPerson(memberOf(BEN, { favorites: [LEGO] }));
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 2, carts: 1 });
    // Saying it twice changes nothing
    interest.setPerson(memberOf(BEN, { favorites: [LEGO] }));
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 2, carts: 1 });
    interest.setPerson(memberOf(ANA, { favorites: [], cart: [] }));
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 1, carts: 0 });
  });

  it('a full read that is a little behind doesn’t undo a click, a later one counts', async () => {
    const { interest, now, wait } = setUp();
    interest.setEveryone([], now());
    interest.setPerson(memberOf(ANA, { favorites: [LEGO] }));
    wait(1000);
    interest.setEveryone([memberOf(ANA, { favorites: [] })], now());
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 1, carts: 0 });
    wait(60 * 60 * 1000);
    interest.setEveryone([memberOf(ANA, { favorites: [] })], now());
    expect(await interest.totalsOf(LEGO)).toEqual({ hearts: 0, carts: 0 });
  });

  it('asks Sharetribe who the seller is once, and only for a listing with a heart or cart', async () => {
    const { client, interest, now } = setUp();
    interest.setEveryone([memberOf(ANA, { favorites: [LEGO] })], now());
    await interest.totalsOf(COMIC);
    expect(client.get).not.toHaveBeenCalled();
    await interest.totalsOf(LEGO);
    await interest.totalsOf(LEGO);
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('answers nothing when the seller can’t be looked up, and 0 for a closed listing', async () => {
    const down = setUp();
    down.interest.setEveryone([memberOf(ANA, { favorites: [LEGO] })], down.now());
    down.client.get.mockRejectedValue(Object.assign(new Error('busy'), { status: 503 }));
    expect(await down.interest.totalsOf(LEGO)).toBeNull();

    const closed = setUp({ state: 'closed' });
    closed.interest.setEveryone([memberOf(ANA, { favorites: [LEGO] })], closed.now());
    expect(await closed.interest.totalsOf(LEGO)).toEqual({ hearts: 0, carts: 0 });
  });
});
