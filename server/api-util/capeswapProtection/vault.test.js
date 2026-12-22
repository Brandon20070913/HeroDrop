const { ENV, fakeBucket, fakeOrders, paidOrder } = require('./testHelpers');
const storage = require('../capeswapFirsts/privateStorage');
const vaultLib = require('./vault');
const { storedFilesOf } = require('./orderSnapshot');
const { saveStampCheck } = require('./stampChecks');

const TX = '00000000-0000-4000-8000-00000000f001';
const LISTING = '00000000-0000-4000-8000-000000001001';
const BUYER = '00000000-0000-4000-8000-00000000b001';
const SELLER = '00000000-0000-4000-8000-000000005001';
const ON = { ...ENV, PROTECT_ORDER_VAULT: 'true' };
const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const now = () => NOW;

const listing = (extra = {}) => ({
  id: LISTING,
  type: 'listing',
  attributes: {
    title: 'Sideshow Batman 142/500',
    description: 'Displayed in a case.',
    price: { amount: 35000, currency: 'USD' },
    state: 'published',
    publicData: {
      condition: 'like-new',
      box: 'opened',
      contents: 'missing',
      capeswapMissingParts: 'One hand',
      editionNumber: 142,
      editionSize: 500,
      gradingCompany: 'cgc',
      certNumber: '4123456001',
      capeswapProtectionPhotos: { flatLay: 'img-2' },
    },
    metadata: {
      capeswapPhotoPrints: { v: 1, images: { 'img-1': 'a1b2c3d4e5f60718' } },
      capeswapQuestions: [
        {
          id: 'qa1b2c3d4e5f6',
          q: 'Is the cape original?',
          at: '2026-12-19T10:00:00.000Z',
          a: 'Yes, it came with it.',
          aAt: '2026-12-19T11:00:00.000Z',
        },
      ],
    },
    ...extra,
  },
  relationships: {
    images: { data: [{ id: 'img-1', type: 'image' }, { id: 'img-2', type: 'image' }] },
  },
  images: ['img-1', 'img-2'].map(id => ({
    id,
    type: 'image',
    attributes: { variants: { 'scaled-xlarge': { url: `https://photos.example.com/${id}` } } },
  })),
});

const users = [
  {
    id: BUYER,
    type: 'user',
    attributes: {
      email: 'buyer@example.com',
      createdAt: '2026-12-01T09:00:00.000Z',
      profile: {
        firstName: 'Bea',
        lastName: 'Buyer',
        protectedData: { terms: ['tos-and-privacy'] },
      },
    },
  },
  { id: SELLER, type: 'user', attributes: { profile: { displayName: 'Sam S' } } },
];
const message = (id, at, sender, content) => ({
  tx: TX,
  id,
  type: 'message',
  attributes: { content, createdAt: at },
  relationships: { sender: { data: { id: sender, type: 'user' } } },
});

const fetchPhoto = async url => ({
  ok: true,
  headers: { get: () => 'image/jpeg' },
  arrayBuffer: async () => Buffer.from(`photo ${url}`),
});

const eventOf = (eventType, resource) => ({ attributes: { eventType, resource } });

const worldOf = ({ order = {}, listings = [listing()], messages = [] } = {}) => {
  const bucket = fakeBucket();
  const world = fakeOrders({
    orders: [paidOrder({ id: TX, ...order })],
    listings,
    users,
    messages,
  });
  const options = { client: world.client, env: ON, transport: bucket.transport, now, fetchPhoto };
  const handler = vaultLib.createVaultHandler(options);
  const txEvent = () => {
    const { attributes } = world.store.get(TX);
    return eventOf('transaction/updated', {
      id: TX,
      attributes: JSON.parse(JSON.stringify(attributes)),
    });
  };
  const read = () =>
    vaultLib.readVault({
      transactionId: TX,
      metadata: world.store.get(TX).attributes.metadata,
      env: ON,
      transport: bucket.transport,
    });
  return { ...world, bucket, options, handler, txEvent, read };
};

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
afterEach(() => console.log.mockRestore()); // eslint-disable-line no-console

describe('CapeSwap protection suite: the order vault', () => {
  it('keeps the listing as it was at checkout, even when it changes a minute later', async () => {
    const w = worldOf();
    const req = { ip: '::ffff:203.0.113.9', get: () => 'Test browser' };
    await vaultLib.noteOrderStart({ ...w.options, transactionId: TX, req });
    const changed = listing({ title: 'Changed later', price: { amount: 100, currency: 'USD' } });
    const later = fakeOrders({ orders: [w.store.get(TX)], listings: [changed], users });
    await vaultLib.syncOrder({ ...w.options, client: later.client, transactionId: TX });
    const { entries, intact } = await vaultLib.readVault({
      transactionId: TX,
      metadata: later.store.get(TX).attributes.metadata,
      env: ON,
      transport: w.bucket.transport,
    });
    expect(intact).toBe(true);
    expect(entries.map(e => e.kind)).toEqual(['start', 'payment', 'photos', 'steps']);
    const [start, payment, photos] = entries;
    expect(start.data.connection).toEqual({ ip: '203.0.113.9', userAgent: 'Test browser' });
    expect(start.data.listing).toMatchObject({
      title: 'Sideshow Batman 142/500',
      description: 'Displayed in a case.',
      price: { amount: 35000, currency: 'USD' },
      condition: { condition: 'like-new', contents: 'missing', missingParts: 'One hand' },
      numbers: { editionNumber: 142, editionSize: 500, certNumber: '4123456001' },
      closeUps: { flatLay: 'img-2' },
      questions: [{ question: 'Is the cape original?', answer: 'Yes, it came with it.' }],
    });
    expect(start.data.listing.photos[0]).toMatchObject({ id: 'img-1', pHash: 'a1b2c3d4e5f60718' });
    expect(payment.data).toMatchObject({
      paidAt: '2026-12-20T10:01:00.000Z',
      paymentIntentId: 'pi_test1234567890',
      terms: { accepted: ['tos-and-privacy'], at: '2026-12-01T09:00:00.000Z' },
      buyer: { email: 'buyer@example.com', name: 'Bea Buyer' },
    });
    // Each photo is copied under its own SHA-256
    expect(photos.data.photos).toHaveLength(2);
    photos.data.photos.forEach(p => {
      expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(w.bucket.files.has(p.file)).toBe(true);
    });
  });

  it('adds what happens after the purchase, with copies of the photos, and never twice', async () => {
    const w = worldOf({
      messages: [message('m1', '2026-12-19T09:00:00.000Z', BUYER, 'Is it still boxed?')],
    });
    await w.handler.handle([w.txEvent()]);
    const boxKey = `box-photo/${'a'.repeat(32)}.jpg`;
    w.bucket.files.set(boxKey, Buffer.from('front of the box'));
    const tx = w.store.get(TX).attributes;
    tx.metadata.capeswapBoxPhotos = { photos: { front: { photoKey: boxKey, at: 'x' } } };
    tx.transitions.push({
      transition: 'transition/mark-delivered',
      createdAt: 'z',
      by: 'provider',
    });
    const newMessage = {
      ...message('m2', '2026-12-21T09:00:00.000Z', SELLER, 'Shipped today.'),
    };
    newMessage.relationships.transaction = { data: { id: TX, type: 'transaction' } };
    await w.handler.handle([w.txEvent(), eventOf('message/created', newMessage)]);
    const first = await w.read();
    expect(first.intact).toBe(true);
    expect(first.entries.map(e => e.kind)).toEqual([
      'start',
      'payment',
      'photos',
      'steps',
      'message',
      'steps',
      'evidence',
      'message',
    ]);
    expect(first.entries[4].data).toMatchObject({ text: 'Is it still boxed?', by: 'buyer' });
    expect(first.entries[7].data).toMatchObject({ text: 'Shipped today.', by: 'seller' });
    const { files } = first.entries[6].data;
    expect(files[0]).toMatchObject({ from: boxKey });
    expect(w.bucket.files.get(files[0].file).toString()).toBe('front of the box');
    // The same events again, and the event of the vault's own note: nothing new
    const calls = w.bucket.calls.length;
    await w.handler.handle([w.txEvent()]);
    expect(w.bucket.calls.length).toBe(calls);
    await w.handler.handle([eventOf('message/created', newMessage)]);
    expect((await w.read()).entries).toHaveLength(8);
  });

  it('records how the two factory stamps compared, which is not on the order', async () => {
    const w = worldOf();
    const photoKey = `return-lot/${'c'.repeat(32)}.jpg`;
    w.bucket.files.set(photoKey, Buffer.from('stamp'));
    w.store.get(TX).attributes.metadata.capeswapReturnLotCode = { photo: { photoKey }, tries: 1 };
    const check = { result: 'mismatch', beforeCode: '42S6', afterCode: '11R7' };
    const options = { env: ON, transport: w.bucket.transport };
    await saveStampCheck({ transactionId: TX, photoKey, check, ...options });
    await w.handler.handle([w.txEvent()]);
    const evidence = (await w.read()).entries.filter(e => e.kind === 'evidence');
    expect(evidence.map(e => e.data.key)).toEqual(['capeswapReturnLotCode', 'stampCheck']);
    expect(evidence[1].data.value).toMatchObject(check);
    expect(JSON.stringify(w.store.get(TX).attributes.metadata)).not.toContain('mismatch');
  });

  it("copies only CapeSwap's own private files, whatever a buyer types", () => {
    const own = `box-photo/${'a'.repeat(32)}.jpg`;
    const typed = `${'z'.repeat(8)}/${'0123456789abcdef'.repeat(2)}.jpg`;
    const other = 'anti-scam/protection-disputes-0123456789ab.json';
    expect(storedFilesOf({ a: [own], videoUrl: typed, note: other })).toEqual([own]);
  });

  it('carries on after a crash that lost its place, without writing an entry twice', async () => {
    const w = worldOf();
    await w.handler.handle([w.txEvent()]);
    const before = (await w.read()).entries.length;
    // The storage has the entries, the order forgot them
    delete w.store.get(TX).attributes.metadata.capeswapVault;
    await w.handler.handle([w.txEvent()]);
    const after = await w.read();
    expect(after.entries).toHaveLength(before);
    expect(after.intact).toBe(true);
  });

  it('shows when an entry was changed or is missing', async () => {
    const w = worldOf();
    await w.handler.handle([w.txEvent()]);
    const key = vaultLib.entryKey(TX, 2);
    const saved = w.bucket.files.get(key);
    w.bucket.files.set(key, Buffer.from(saved.toString().replace('Bea', 'Eve')));
    expect(await w.read()).toMatchObject({ intact: false, problem: 'changed-3' });
    w.bucket.files.delete(key);
    expect(await w.read()).toMatchObject({ intact: false, problem: 'missing-2' });
  });

  it('refuses to replace or delete a vault file', async () => {
    const { transport, files } = fakeBucket();
    const key = vaultLib.entryKey(TX, 1);
    const options = { env: ON, transport };
    expect(await storage.putVaultFile(key, 'first', options)).toBe('created');
    expect(await storage.putVaultFile(key, 'second', options)).toBe('exists');
    expect(files.get(key).toString()).toBe('first');
    expect(await storage.deletePrivatePhoto(key, options)).toBe(false);
    expect(files.has(key)).toBe(true);
    await expect(storage.putVaultFile('order-vault/../x.json', 'x', options)).rejects.toThrow();
  });

  it('finds the order of a payment, and leaves unpaid orders alone', async () => {
    const w = worldOf();
    await w.handler.handle([w.txEvent()]);
    const options = { env: ON, transport: w.bucket.transport };
    expect(await vaultLib.orderOfPayment('pi_test1234567890', options)).toBe(TX);
    expect(await vaultLib.orderOfPayment('pi_unknown1234567', options)).toBe(null);
    const unpaid = worldOf();
    unpaid.store.get(TX).attributes.transitions.length = 1;
    await unpaid.handler.handle([unpaid.txEvent()]);
    expect(unpaid.bucket.calls).toEqual([]);
  });

  it('does nothing while its switch is off', async () => {
    const w = worldOf();
    expect(vaultLib.vaultWanted(ENV)).toBe(false);
    expect(await vaultLib.noteOrderStart({ ...w.options, env: ENV, transactionId: TX })).toBe(
      false
    );
    expect(w.bucket.calls).toEqual([]);
  });

  it('asks for the same events again when the storage is down', async () => {
    const w = worldOf();
    const down = async () => ({ ok: false, status: 503 });
    const handler = vaultLib.createVaultHandler({ ...w.options, transport: down });
    expect(await handler.handle([w.txEvent()])).toEqual({ failed: 1 });
  });
});
