/**
 * CapeSwap protection suite: stand-ins for the tests. Nothing here talks to Sharetribe, Stripe,
 * the label company or a real storage bucket.
 */

const ENV = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'private',
  PRIVATE_STORAGE_KEY_ID: 'key',
  PRIVATE_STORAGE_SECRET: 'storage-secret',
};

/**
 * A storage bucket in memory that keeps the rules the vault relies on: "If-None-Match: *" is
 * refused with 412 when the name is taken.
 */
const fakeBucket = () => {
  const files = new Map();
  const calls = [];
  const transport = async (url, { method, headers, body } = {}) => {
    const key = decodeURIComponent(new URL(url).pathname).replace(/^\/private\//, '');
    calls.push({ method, key });
    if (method === 'PUT') {
      if (headers['if-none-match'] === '*' && files.has(key)) {
        return { ok: false, status: 412 };
      }
      files.set(key, Buffer.from(body));
      return { ok: true, status: 200 };
    }
    if (method === 'DELETE') {
      files.delete(key);
      return { ok: true, status: 204 };
    }
    const bytes = files.get(key);
    return bytes
      ? {
          ok: true,
          status: 200,
          text: async () => bytes.toString('utf8'),
          arrayBuffer: async () => bytes,
        }
      : { ok: false, status: 404 };
  };
  return { files, calls, transport };
};

/**
 * A small Integration API with orders, listings and users, in Sharetribe's real shape: plain
 * text IDs, and only the relationships asked for.
 *
 * @param {Object} world { orders: [], listings: [], users: [], messages: [] }
 */
const fakeOrders = ({ orders = [], listings = [], users = [], messages = [] }) => {
  const copy = v => JSON.parse(JSON.stringify(v));
  const store = new Map(orders.map(o => [o.id, copy(o)]));
  const writes = [];
  const wantedOf = query => `${query.include || ''}`.split(',').map(s => s.trim());
  const show = (tx, query) => {
    const wanted = wantedOf(query);
    const ref = (type, id) => ({ data: id ? { id, type } : null });
    const relationships = {
      ...(wanted.includes('customer') ? { customer: ref('user', tx.customerId) } : {}),
      ...(wanted.includes('provider') ? { provider: ref('user', tx.providerId) } : {}),
      ...(wanted.includes('listing') ? { listing: ref('listing', tx.listingId) } : {}),
    };
    const included = [
      ...users.filter(
        u =>
          (wanted.includes('customer') && u.id === tx.customerId) ||
          (wanted.includes('provider') && u.id === tx.providerId)
      ),
      ...(wanted.includes('listing') ? listings.filter(l => l.id === tx.listingId) : []),
      ...(wanted.includes('messages') ? messages.filter(m => m.tx === tx.id) : []),
    ];
    return {
      data: copy({ id: tx.id, type: 'transaction', attributes: tx.attributes, relationships }),
      included: copy(included),
    };
  };
  const client = {
    get: async (path, query = {}) => {
      if (path === 'transactions/show') {
        const tx = store.get(query.id);
        if (!tx) {
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return show(tx, query);
      }
      if (path === 'transactions/query') {
        const last = query.lastTransitions ? query.lastTransitions.split(',') : null;
        const found = [...store.values()].filter(
          tx =>
            (!last || last.includes(tx.attributes.lastTransition)) &&
            (!query.providerId || tx.providerId === query.providerId) &&
            (!query.customerId || tx.customerId === query.customerId)
        );
        const shown = found.map(tx => show(tx, query));
        return {
          data: shown.map(s => s.data),
          included: shown.flatMap(s => s.included),
          meta: { totalPages: 1 },
        };
      }
      if (path === 'listings/show') {
        const listing = listings.find(l => l.id === query.id);
        const wanted = wantedOf(query);
        const author =
          wanted.includes('author') && listing?.authorId
            ? { relationships: { author: { data: { id: listing.authorId, type: 'user' } } } }
            : {};
        return {
          data: listing ? copy({ ...listing, ...author }) : null,
          included: wanted.includes('images') ? copy(listing?.images || []) : [],
        };
      }
      if (path === 'listings/query') {
        const states = `${query.states || ''}`.split(',');
        return {
          data: copy(
            listings.filter(
              l => l.authorId === query.authorId && states.includes(l.attributes.state)
            )
          ),
          meta: { totalPages: 1 },
        };
      }
      if (path === 'users/show') {
        const user = users.find(u => u.id === query.id);
        const account =
          wantedOf(query).includes('stripeAccount') && user?.stripeAccountId
            ? [{ type: 'stripeAccount', attributes: { stripeAccountId: user.stripeAccountId } }]
            : [];
        return { data: copy(user || null), included: account };
      }
      throw new Error(`fake integration: no ${path}`);
    },
    post: async (path, body) => {
      writes.push({ path, body: copy(body) });
      const listing = path.startsWith('listings/') && listings.find(l => l.id === body.id);
      if (listing) {
        listing.attributes.metadata = {
          ...listing.attributes.metadata,
          ...copy(body.metadata || {}),
        };
        const states = { 'listings/close': 'closed', 'listings/open': 'published' };
        listing.attributes.state = states[path] || listing.attributes.state;
      }
      const tx = store.get(body.id);
      if (path === 'transactions/update_metadata' && tx) {
        const merged = { ...(tx.attributes.metadata || {}), ...copy(body.metadata) };
        Object.keys(merged).forEach(k => merged[k] === null && delete merged[k]);
        tx.attributes.metadata = merged;
      }
      if (path === 'transactions/transition' && tx) {
        tx.attributes.lastTransition = body.transition;
        tx.attributes.transitions = [
          ...(tx.attributes.transitions || []),
          { transition: body.transition, createdAt: '2026-12-21T12:00:00.000Z', by: 'operator' },
        ];
      }
      return { data: tx ? show(tx, {}).data : null };
    },
  };
  return { client, store, writes };
};

/** One paid order. */
const paidOrder = ({
  id,
  customerId = '00000000-0000-4000-8000-00000000b001',
  providerId = '00000000-0000-4000-8000-000000005001',
  listingId = '00000000-0000-4000-8000-000000001001',
  cents = 35000,
  steps = [],
  metadata = {},
  protectedData = {},
  processVersion = 8,
  paymentIntentId = 'pi_test1234567890',
}) => {
  const transitions = [
    ['transition/request-payment', '2026-12-20T10:00:00.000Z', 'customer'],
    ['transition/confirm-payment', '2026-12-20T10:01:00.000Z', 'customer'],
    ...steps,
  ].map(([transition, createdAt, by]) => ({
    transition,
    createdAt: createdAt || '2026-12-21T10:00:00.000Z',
    by: by || 'provider',
  }));
  return {
    id,
    customerId,
    providerId,
    listingId,
    attributes: {
      createdAt: '2026-12-20T10:00:00.000Z',
      processName: 'default-purchase',
      processVersion,
      payinTotal: { amount: cents + 1500, currency: 'USD' },
      payoutTotal: { amount: Math.round(cents * 0.92), currency: 'USD' },
      lineItems: [
        {
          code: 'line-item/item',
          quantity: '1',
          unitPrice: { amount: cents, currency: 'USD' },
          lineTotal: { amount: cents, currency: 'USD' },
          includeFor: ['customer', 'provider'],
          reversal: false,
        },
      ],
      lastTransition: transitions[transitions.length - 1].transition,
      lastTransitionedAt: transitions[transitions.length - 1].createdAt,
      transitions,
      protectedData: {
        deliveryMethod: 'shipping',
        stripePaymentIntents: { default: { stripePaymentIntentId: paymentIntentId } },
        shippingDetails: {
          name: 'Bea Buyer',
          phoneNumber: '512-555-0199',
          address: {
            line1: '1 Main St',
            city: 'Austin',
            state: 'TX',
            postalCode: '78701',
            country: 'US',
          },
        },
        ...protectedData,
      },
      metadata,
    },
  };
};

module.exports = { ENV, fakeBucket, fakeOrders, paidOrder };
