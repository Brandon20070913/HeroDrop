/**
 * Tests only: a small stand-in for Sharetribe's Integration API, kept in memory. It answers the
 * calls the CapeSwap safety features make, in the shapes Sharetribe's API reference gives.
 *
 *   const world = createWorld();
 *   const seller = world.addUser({ displayName: 'Sam' });
 *   const listing = world.addListing({ authorId: seller.id, price: 4500 });
 *   await something({ client: world.client });
 */
let counter = 0;

const nextId = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

const uuid = id => ({ uuid: id });

const createWorld = ({ now = () => new Date('2027-01-05T12:00:00.000Z') } = {}) => {
  const users = new Map();
  const listings = new Map();
  const transactions = new Map();
  const messages = [];
  const events = [];
  const calls = [];
  let sequence = 100;
  let failNext = null;

  const userResource = user => ({
    id: uuid(user.id),
    type: 'user',
    attributes: {
      banned: !!user.banned,
      deleted: !!user.deleted,
      email: user.email,
      createdAt: user.createdAt,
      profile: {
        displayName: user.displayName,
        publicData: user.publicData,
        privateData: user.privateData,
        protectedData: user.protectedData,
        metadata: user.metadata,
      },
    },
  });

  const listingResource = listing => ({
    id: uuid(listing.id),
    type: 'listing',
    attributes: {
      title: listing.title,
      description: listing.description,
      state: listing.state,
      createdAt: listing.createdAt,
      price: listing.price == null ? null : { amount: listing.price, currency: 'USD' },
      publicData: listing.publicData,
      privateData: listing.privateData,
      metadata: listing.metadata,
    },
    relationships: {
      author: { data: { id: uuid(listing.authorId), type: 'user' } },
      // A listing's photos: [{ id, variants: { name: { url } } }]
      images: { data: (listing.images || []).map(i => ({ id: uuid(i.id), type: 'image' })) },
    },
  });

  const imageResource = image => ({
    id: uuid(image.id),
    type: 'image',
    attributes: { variants: image.variants || {} },
  });

  const transactionResource = tx => ({
    id: uuid(tx.id),
    type: 'transaction',
    attributes: {
      lastTransition: tx.lastTransition,
      // The steps so far: [{ transition, createdAt, by }]
      transitions: tx.transitions || [],
      createdAt: tx.createdAt,
      metadata: tx.metadata,
      protectedData: tx.protectedData,
    },
    relationships: {
      customer: { data: { id: uuid(tx.customerId), type: 'user' } },
      provider: { data: { id: uuid(tx.providerId), type: 'user' } },
      listing: { data: { id: uuid(tx.listingId), type: 'listing' } },
    },
  });

  const messageResource = message => ({
    id: uuid(message.id),
    type: 'message',
    attributes: { content: message.content, createdAt: message.createdAt },
    relationships: {
      sender: { data: { id: uuid(message.senderId), type: 'user' } },
      transaction: { data: { id: uuid(message.transactionId), type: 'transaction' } },
    },
  });

  const addEvent = (eventType, resource, source = 'source/marketplace-api') => {
    sequence += 1;
    events.push({
      id: uuid(nextId()),
      type: 'event',
      attributes: {
        eventType,
        sequenceId: sequence,
        createdAt: now().toISOString(),
        source,
        resourceId: resource.id,
        resourceType: resource.type,
        resource,
      },
    });
    return sequence;
  };

  const addUser = (fields = {}) => {
    const user = {
      id: fields.id || nextId(),
      email: fields.email || `user${counter}@example.com`,
      displayName: fields.displayName || 'Member',
      createdAt: now().toISOString(),
      publicData: {},
      privateData: {},
      protectedData: {},
      metadata: {},
      ...fields,
    };
    users.set(user.id, user);
    return user;
  };

  const addListing = (fields = {}) => {
    const listing = {
      id: fields.id || nextId(),
      title: 'A figure',
      description: 'In the box.',
      state: 'published',
      createdAt: now().toISOString(),
      price: 4500,
      publicData: {},
      privateData: {},
      metadata: {},
      ...fields,
    };
    listings.set(listing.id, listing);
    if (fields.silent !== true) {
      addEvent('listing/created', listingResource(listing));
    }
    return listing;
  };

  // A change made by the seller (in the browser), with its event
  const sellerEdits = (listingId, changes) => {
    const listing = listings.get(listingId);
    Object.assign(listing, changes);
    addEvent('listing/updated', listingResource(listing));
    return listing;
  };

  const addTransaction = (fields = {}) => {
    const tx = {
      id: fields.id || nextId(),
      lastTransition: 'transition/confirm-payment',
      createdAt: now().toISOString(),
      metadata: {},
      protectedData: {},
      ...fields,
    };
    transactions.set(tx.id, tx);
    return tx;
  };

  const addMessage = (fields = {}) => {
    const message = { id: fields.id || nextId(), createdAt: now().toISOString(), ...fields };
    messages.push(message);
    addEvent('message/created', messageResource(message));
    return message;
  };

  const notFound = () => {
    const error = new Error('Not found');
    error.status = 404;
    return error;
  };

  const paged = (items, query) => {
    const perPage = Number(query.perPage) || 100;
    const page = Number(query.page) || 1;
    const totalPages = Math.max(1, Math.ceil(items.length / perPage));
    return {
      data: items.slice((page - 1) * perPage, page * perPage),
      included: [],
      meta: { totalItems: items.length, totalPages, page, perPage },
    };
  };

  const get = async (path, query = {}) => {
    calls.push({ method: 'GET', path, query });
    if (failNext) {
      const error = failNext;
      failNext = null;
      throw error;
    }
    if (path === 'users/show') {
      const user = users.get(query.id);
      if (!user) {
        throw notFound();
      }
      return { data: userResource(user) };
    }
    if (path === 'users/query') {
      return paged(Array.from(users.values()).map(userResource), query);
    }
    if (path === 'listings/show') {
      const listing = listings.get(query.id);
      if (!listing) {
        throw notFound();
      }
      const author = users.get(listing.authorId);
      const wanted = `${query.include || ''}`;
      return {
        data: listingResource(listing),
        included: [
          ...(wanted.includes('author') && author ? [userResource(author)] : []),
          ...(wanted.includes('images') ? (listing.images || []).map(imageResource) : []),
        ],
      };
    }
    if (path === 'listings/query') {
      const states = query.states ? `${query.states}`.split(',') : null;
      const found = Array.from(listings.values())
        .filter(l => !query.authorId || l.authorId === query.authorId)
        .filter(l => !states || states.includes(l.state));
      const answer = paged(found.map(listingResource), query);
      if (`${query.include || ''}`.includes('author')) {
        answer.included = found
          .map(l => users.get(l.authorId))
          .filter(Boolean)
          .map(userResource);
      }
      return answer;
    }
    if (path === 'transactions/show') {
      const tx = transactions.get(query.id);
      if (!tx) {
        throw notFound();
      }
      const wanted = `${query.include || ''}`;
      const txListing = wanted.includes('listing') ? listings.get(tx.listingId) : null;
      return {
        data: transactionResource(tx),
        included: [
          ...[
            wanted.includes('customer') ? users.get(tx.customerId) : null,
            wanted.includes('provider') ? users.get(tx.providerId) : null,
          ]
            .filter(Boolean)
            .map(userResource),
          ...(txListing ? [listingResource(txListing)] : []),
        ],
      };
    }
    if (path === 'messages/query') {
      const found = messages
        .filter(m => m.transactionId === query.transactionId)
        .slice()
        .reverse();
      return paged(found.map(messageResource), query);
    }
    if (path === 'events/query') {
      const types = query.eventTypes ? `${query.eventTypes}`.split(',') : null;
      const after = query.startAfterSequenceId;
      const since = query.createdAtStart ? Date.parse(query.createdAtStart) : null;
      const found = events
        .filter(e => !types || types.includes(e.attributes.eventType))
        .filter(e => (after == null ? true : e.attributes.sequenceId > Number(after)))
        .filter(e => (since == null ? true : Date.parse(e.attributes.createdAt) >= since));
      const perPage = Number(query.perPage) || 100;
      return { data: found.slice(0, perPage) };
    }
    throw new Error(`testWorld: no answer for GET ${path}`);
  };

  const post = async (path, body = {}) => {
    calls.push({ method: 'POST', path, body });
    if (failNext) {
      const error = failNext;
      failNext = null;
      throw error;
    }
    if (path === 'users/update_profile') {
      const user = users.get(body.id);
      if (!user) {
        throw notFound();
      }
      ['publicData', 'privateData', 'protectedData', 'metadata'].forEach(key => {
        if (body[key]) {
          // Sharetribe merges the top-level keys; null removes one
          user[key] = { ...user[key], ...body[key] };
          Object.keys(body[key]).forEach(k => {
            if (body[key][k] === null) {
              delete user[key][k];
            }
          });
        }
      });
      addEvent('user/updated', userResource(user), 'source/integration-api');
      return { data: userResource(user) };
    }
    const listing = listings.get(body.id);
    if (path.startsWith('listings/')) {
      if (!listing) {
        throw notFound();
      }
      if (path === 'listings/update') {
        if (body.metadata) {
          listing.metadata = { ...listing.metadata, ...body.metadata };
        }
      } else if (path === 'listings/close') {
        listing.state = 'closed';
      } else if (path === 'listings/open') {
        listing.state = 'published';
      } else if (path === 'listings/approve') {
        if (listing.state !== 'pendingApproval') {
          const error = new Error('Conflict');
          error.status = 409;
          throw error;
        }
        listing.state = 'published';
      } else {
        throw new Error(`testWorld: no answer for POST ${path}`);
      }
      addEvent('listing/updated', listingResource(listing), 'source/integration-api');
      return { data: listingResource(listing) };
    }
    if (path === 'transactions/update_metadata') {
      const tx = transactions.get(body.id);
      if (!tx) {
        throw notFound();
      }
      tx.metadata = { ...tx.metadata, ...body.metadata };
      return { data: transactionResource(tx) };
    }
    throw new Error(`testWorld: no answer for POST ${path}`);
  };

  return {
    client: { get, post },
    addUser,
    addListing,
    addTransaction,
    addMessage,
    addEvent,
    sellerEdits,
    users,
    listings,
    transactions,
    messages,
    events,
    calls,
    failNextWith: error => {
      failNext = error;
    },
    writes: () => calls.filter(c => c.method === 'POST'),
    lastSequenceId: () => sequence,
  };
};

module.exports = { createWorld };
