const { createKeeper, keeperUserId } = require('./keeper');
const { createWorld } = require('./testWorld');

const OWNER = '5f1b2c3d-0000-4000-8000-000000000001';
const KEEPER = '5f1b2c3d-0000-4000-8000-000000000009';

describe("CapeSwap: the server's private notebook", () => {
  it('uses the first admin as the keeper, unless a keeper is named', () => {
    expect(keeperUserId({})).toBe(null);
    expect(keeperUserId({ ADMIN_USER_IDS: `${OWNER},${KEEPER}` })).toBe(OWNER);
    expect(keeperUserId({ ADMIN_USER_IDS: OWNER, CAPESWAP_KEEPER_USER_ID: KEEPER })).toBe(KEEPER);
    expect(keeperUserId({ ADMIN_USER_IDS: OWNER, CAPESWAP_KEEPER_USER_ID: 'nonsense' })).toBe(
      OWNER
    );
  });

  it('saves a value in the keeper’s private data and reads it back', async () => {
    const world = createWorld();
    const owner = world.addUser({ id: OWNER, privateData: { cart: ['a'] } });
    const keeper = createKeeper({ client: world.client, userId: OWNER });
    expect(await keeper.read('capeswapEventPlace')).toBe(null);
    await keeper.update('capeswapEventPlace', () => ({ sequenceId: 7 }));
    expect(owner.privateData).toEqual({ cart: ['a'], capeswapEventPlace: { sequenceId: 7 } });
    // A second keeper (the server after a restart) finds it
    const later = createKeeper({ client: world.client, userId: OWNER });
    expect(await later.read('capeswapEventPlace')).toEqual({ sequenceId: 7 });
  });

  it('runs changes one after another, each on the newest copy', async () => {
    const world = createWorld();
    const owner = world.addUser({ id: OWNER });
    const keeper = createKeeper({ client: world.client, userId: OWNER });
    await Promise.all(
      [1, 2, 3, 4, 5].map(n => keeper.update('list', current => [...(current || []), n]))
    );
    expect(owner.privateData.list).toEqual([1, 2, 3, 4, 5]);
  });

  it('writes nothing when the change answers undefined, and carries on after a failure', async () => {
    const world = createWorld();
    const owner = world.addUser({ id: OWNER });
    const keeper = createKeeper({ client: world.client, userId: OWNER });
    await keeper.update('list', () => undefined);
    expect(world.writes()).toHaveLength(0);
    world.failNextWith(Object.assign(new Error('busy'), { status: 503 }));
    await expect(keeper.update('list', () => [1])).rejects.toThrow('busy');
    await keeper.update('list', current => [...(current || []), 2]);
    expect(owner.privateData.list).toEqual([2]);
  });

  it('fails clearly when the keeper account does not exist', async () => {
    const world = createWorld();
    const keeper = createKeeper({ client: world.client, userId: OWNER });
    await expect(keeper.read('anything')).rejects.toMatchObject({ status: 404 });
  });
});
