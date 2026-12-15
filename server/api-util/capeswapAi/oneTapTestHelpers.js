/**
 * CapeSwap AI one-tap features: stand-ins for the tests. Nothing here talks to Sharetribe or
 * Anthropic.
 */

// A small stand-in for Express's response
const mockRes = () => {
  const res = { statusCode: 200, body: null, headers: {}, cookies: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = (name, value) => {
    res.headers[name] = value;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.cookie = (name, value) => {
    res.cookies[name] = value;
    return res;
  };
  res.end = () => res;
  return res;
};

const mockReq = (body = {}, extra = {}) => ({
  body,
  query: {},
  cookies: {},
  ip: '203.0.113.7',
  ...extra,
});

/**
 * A listing as Sharetribe's Integration API really sends it to this site's client (plain JSON):
 * IDs are plain text, and only the relationships asked for with `include` are there.
 *
 * @param {Object} listing an integrationListing
 * @param {string|Array<string>?} include e.g. 'author,images'
 */
const asSharetribeJson = (listing, include) => {
  const wanted = (Array.isArray(include) ? include : `${include || ''}`.split(','))
    .map(s => s.trim())
    .filter(Boolean);
  const plain = ref => (ref && typeof ref === 'object' ? ref.uuid : ref);
  const relationships = {};
  Object.entries(listing.relationships || {}).forEach(([name, rel]) => {
    if (!wanted.includes(name)) {
      return;
    }
    const data = rel?.data;
    relationships[name] = {
      data: Array.isArray(data)
        ? data.map(d => ({ ...d, id: plain(d.id) }))
        : data
        ? { ...data, id: plain(data.id) }
        : null,
    };
  });
  return {
    ...JSON.parse(JSON.stringify(listing)),
    id: plain(listing.id),
    relationships,
  };
};

/**
 * A fake Integration API with listings (and users) kept in memory. Records every write.
 *
 * @param {Array<Object>} listings Integration API style listings ({ id: { uuid }, attributes, relationships })
 * @param {Object?} options { users: [], included: [], realShape }
 *   realShape: answer listings/show the way Sharetribe really does (asSharetribeJson)
 */
const fakeIntegration = (listings = [], { users = [], included = [], realShape = false } = {}) => {
  const store = new Map(listings.map(l => [l.id.uuid, JSON.parse(JSON.stringify(l))]));
  const writes = [];
  const idOf = v => (v && typeof v === 'object' ? v.uuid : v);
  const client = {
    get: async (path, query = {}) => {
      if (path === 'listings/show') {
        const l = store.get(idOf(query.id));
        if (!l) {
          const e = new Error('not found');
          e.status = 404;
          throw e;
        }
        return { data: realShape ? asSharetribeJson(l, query.include) : l, included };
      }
      if (path === 'listings/query') {
        const states = query.states ? `${query.states}`.split(',') : null;
        let data = [...store.values()].filter(l => !states || states.includes(l.attributes.state));
        Object.keys(query)
          .filter(k => k.startsWith('pub_'))
          .forEach(k => {
            const key = k.slice(4);
            data = data.filter(l => `${l.attributes.publicData?.[key]}` === `${query[k]}`);
          });
        if (query.authorId) {
          data = data.filter(l => l.relationships?.author?.data?.id?.uuid === query.authorId);
        }
        return { data, included, meta: { totalPages: 1 } };
      }
      if (path === 'users/show') {
        return { data: users.find(u => u.id.uuid === idOf(query.id)) || null };
      }
      throw new Error(`fake integration: no ${path}`);
    },
    post: async (path, body) => {
      writes.push({ path, body: JSON.parse(JSON.stringify(body)) });
      const l = store.get(idOf(body.id));
      if (path === 'listings/update' && l) {
        ['metadata', 'publicData', 'privateData'].forEach(key => {
          if (body[key]) {
            // As on Sharetribe: top-level keys are replaced, and a key set to null is removed
            const merged = { ...(l.attributes[key] || {}), ...body[key] };
            Object.keys(merged).forEach(k => merged[k] === null && delete merged[k]);
            l.attributes[key] = merged;
          }
        });
        if (Array.isArray(body.images)) {
          l.relationships.images = {
            data: body.images.map(i => ({ id: { uuid: idOf(i) }, type: 'image' })),
          };
        }
      } else if (path === 'listings/close' && l) {
        l.attributes.state = 'closed';
      } else if (path === 'listings/open' && l) {
        l.attributes.state = 'published';
      }
      return { data: l || null };
    },
  };
  return { client, store, writes };
};

/**
 * An Integration API style listing.
 */
const integrationListing = ({
  id,
  title = 'Item',
  state = 'published',
  authorId = 'author-1',
  publicData = {},
  metadata = {},
  privateData = {},
  description = '',
  price = { amount: 5000, currency: 'USD' },
  imageIds = [],
  createdAt = '2026-12-01T10:00:00.000Z',
}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { title, description, state, publicData, metadata, privateData, price, createdAt },
  relationships: {
    author: { data: { id: { uuid: authorId }, type: 'user' } },
    images: { data: imageIds.map(i => ({ id: { uuid: i }, type: 'image' })) },
  },
});

/**
 * A stand-in for the Marketplace API SDK the server makes for each request.
 *
 * @param {Object} options
 * @param {string?} options.userId signed in as this user; none: a visitor
 * @param {string?} options.email the signed-in user's email
 * @param {Object?} options.extra more SDK parts (listings, ownListings, ...)
 */
const fakeSdk = ({ userId, email, profile = {}, extra = {} } = {}) => ({
  currentUser: {
    show: () =>
      userId
        ? Promise.resolve({
            data: { data: { id: { uuid: userId }, attributes: { email, profile } } },
          })
        : Promise.reject({ status: 401 }),
  },
  assetsByAlias: () => Promise.reject(new Error('not used: the setup is stubbed')),
  ...extra,
});

module.exports = {
  mockRes,
  mockReq,
  fakeIntegration,
  integrationListing,
  asSharetribeJson,
  fakeSdk,
};
