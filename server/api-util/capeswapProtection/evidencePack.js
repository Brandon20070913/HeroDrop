/**
 * CapeSwap protection suite, Phase 2.3: the evidence pack for a bank dispute.
 *
 * It is made from the order's own record (vault.js): the listing as it was at checkout, the
 * payment, the shipping, the photos taken before it shipped, the messages and the return. An
 * order from before the record was on uses what the order says today, and the pack says so.
 *
 *   recordOf       the order's record in one shape, from the vault or from the order
 *   evidenceTexts  Stripe's text fields, with their size limits
 *   evidenceFiles  up to four PDFs: receipt, shipping, messages, claim and return
 *
 * Only facts CapeSwap has: what was saved, and when. A part that is missing is said to be
 * missing. The carrier's signature name is one of those: the label company doesn't share it.
 */
const suite = require('../../../src/config/configProtectionSuite');
const sealed = require('../../../src/config/configSealedProtection');
const antiSwap = require('../../../src/config/configAntiSwap');
const antiScam = require('../../../src/config/configAntiScam');
const labelsCore = require('../../../src/util/capeswapLabelsCore');
const trackingCore = require('../../../src/util/capeswapPayoutAfterDeliveryCore');
const { stepName } = require('../../../src/util/capeswapEvidenceBundleCore');
const { SHIP_PHOTO_KEY } = require('../../../src/util/capeswapShipPhotoCore');
const { DISPUTE_PHOTOS_KEY } = require('../../../src/util/capeswapDisputePhotosCore');
const orderCore = require('../../../src/util/capeswapOrderProtectionCore');
const storage = require('../capeswapFirsts/privateStorage');
const { idOf } = require('../capeswapFirsts/integration');
const snapshot = require('./orderSnapshot');
const { readStampCheck } = require('./stampChecks');
const vault = require('./vault');
const { createPdf } = require('./pdf');

const K = sealed.keys;
// Stripe's limits: 20,000 characters in one text field and 150,000 in all; files of 4.5 MB and
// fewer than 50 pages together
const TEXT_MAX = 20000;
const FILES_MAX_BYTES = 4.2 * 1024 * 1024;
const MAX_PICTURES = 40;
const MAX_MESSAGE_PAGES = 15;
const DESCRIPTION_MAX = 4000;

const day = iso => {
  const d = new Date(iso || NaN);
  return Number.isNaN(d.getTime())
    ? 'time not saved'
    : `${d
        .toISOString()
        .slice(0, 16)
        .replace('T', ' ')} UTC`;
};
const dollars = money =>
  Number.isInteger(money?.amount)
    ? `$${(money.amount / 100).toFixed(2)} ${money.currency || 'USD'}`
    : 'not saved';
const lines = list => list.filter(l => l !== null && l !== undefined && l !== false).join('\n');

// ---------------------------------------------------------------- the record

const fromVault = ({ entries, intact, problem }) => {
  const latest = {};
  const files = {};
  const messages = [];
  const steps = [];
  let start = null;
  let payment = null;
  let photos = null;
  entries.forEach(entry => {
    const { kind, data, at } = entry;
    if (kind === 'start') {
      start = start || { ...data, at };
    } else if (kind === 'payment') {
      payment = payment || data;
    } else if (kind === 'photos') {
      photos = photos || data.photos;
    } else if (kind === 'steps') {
      steps.push(...data.steps);
    } else if (kind === 'message') {
      messages.push(data);
    } else if (kind === 'evidence') {
      latest[data.key] = data.value;
      // Where each photo's copy is in the vault: a later change can't touch it
      (data.files || []).forEach(f => {
        if (f.file) {
          files[f.from] = { file: f.file, sha256: f.sha256 };
        }
      });
    }
  });
  return {
    source: 'record',
    entries: entries.length,
    intact,
    problem,
    listing: start?.listing || null,
    listingAt: start?.at || null,
    listingLate: start?.late === true,
    connection: start?.connection || null,
    payment,
    listingPhotos: photos || [],
    steps,
    messages,
    evidence: latest,
    files,
  };
};

const fromOrder = ({ order, listing, included, messages }) => {
  const steps = order.tx?.attributes?.transitions || [];
  return {
    source: 'order-today',
    entries: 0,
    intact: false,
    problem: 'no-record',
    listing: listing ? snapshot.listingSnapshotOf(listing, included) : null,
    listingAt: null,
    listingLate: true,
    connection: null,
    payment: snapshot.paymentRecordOf(
      order,
      steps.find(s => orderCore.orderStateOf(s.transition) === 'purchased')?.createdAt
    ),
    listingPhotos: [],
    steps: steps.map(s => ({ step: s.transition, at: s.createdAt || null, by: s.by || null })),
    messages,
    evidence: snapshot
      .changedEvidenceOf(order.tx?.attributes?.metadata)
      .reduce((all, { key, value }) => ({ ...all, [key]: value }), {}),
    files: {},
  };
};

/**
 * @param {Object} params { client, order: from orders.loadOrder, env, transport }
 */
const recordOf = async ({ client, order, env = process.env, transport }) => {
  const transactionId = idOf(order.tx.id);
  const metadata = order.tx.attributes?.metadata || {};
  // How the factory stamps compared: the order record has it once it was brought up to date
  const stampCheck = await readStampCheck({ transactionId, metadata, env, transport });
  const withStamp = record => ({
    ...record,
    evidence: {
      ...(stampCheck ? { [snapshot.STAMP_CHECK]: stampCheck } : {}),
      ...record.evidence,
    },
  });
  if (vault.headOf(metadata).n > 0) {
    return withStamp(fromVault(await vault.readVault({ transactionId, metadata, env, transport })));
  }
  const listingId = idOf(order.listing?.id);
  const shown = listingId
    ? await client.get('listings/show', {
        id: listingId,
        include: 'images',
        'fields.image': `variants.${snapshot.PHOTO_VARIANT}`,
      })
    : null;
  return withStamp(
    fromOrder({
      order,
      listing: shown?.data || order.listing,
      included: shown?.included || [],
      messages: (await vault.messagesOf(client, transactionId)).map(({ from, ...m }) => ({
        ...m,
        by: from === order.customerId ? 'buyer' : from === order.providerId ? 'seller' : 'other',
      })),
    })
  );
};

// ---------------------------------------------------------------- the words

const conditionWords = c =>
  [
    c?.condition && `condition: ${c.condition}`,
    c?.box && `box: ${c.box}`,
    c?.contents && `contents: ${c.contents}`,
    c?.missingParts && `missing parts named in the listing: ${c.missingParts}`,
    c?.flaws && `flaws named in the listing: ${[].concat(c.flaws).join(', ')}`,
    c?.note && `seller's note: ${c.note}`,
  ]
    .filter(Boolean)
    .join('; ');

const numberWords = n =>
  [
    Number.isInteger(n?.editionNumber) &&
      `edition number ${n.editionNumber}${
        Number.isInteger(n.editionSize) ? ` of ${n.editionSize}` : ''
      }`,
    n?.certNumber &&
      `grading certificate ${[n.gradingCompany, n.certNumber].filter(Boolean).join(' ')}`,
    n?.serialOrBarcode && `serial number or barcode ${n.serialOrBarcode}`,
  ]
    .filter(Boolean)
    .join('; ');

const shippingOf = record => {
  const label = labelsCore.labelOf(record.evidence);
  const own = trackingCore.trackingOf(record.evidence);
  const status = labelsCore.labelTrackingOf(record.evidence);
  const shipped = record.steps.find(s =>
    ['transition/mark-delivered', 'transition/operator-mark-delivered'].includes(s.step)
  );
  const delivered = record.steps.find(s => s.step === 'transition/operator-mark-carrier-delivered');
  return {
    carrier: (label?.carrier || own?.carrier || '').toUpperCase(),
    number: label?.trackingNumber || own?.number || '',
    byCapeSwapLabel: !!label,
    signature: !!label?.extras?.signature,
    insuredCents: label?.extras?.insuredCents || null,
    shippedAt: shipped?.at || null,
    deliveredAt: status?.deliveredAt || delivered?.at || null,
  };
};

const addressWords = details => {
  const a = details?.address || {};
  return [details?.name, a.line1, a.line2, a.city, a.state, a.postalCode, a.country]
    .filter(Boolean)
    .join(', ');
};

const productText = record => {
  const l = record.listing;
  if (!l) {
    return '';
  }
  return lines([
    l.title,
    `Price: ${dollars(l.price)}`,
    conditionWords(l.condition),
    numberWords(l.numbers),
    record.listingLate
      ? 'Read from the listing after the purchase.'
      : `As shown to the buyer at checkout, ${day(record.listingAt)}.`,
    '',
    `${l.description || ''}`.slice(0, DESCRIPTION_MAX),
  ]);
};

const accountText = record =>
  lines([
    record.payment?.terms?.at
      ? `The buyer made their CapeSwap account and accepted the Terms of Service on ${day(
          record.payment.terms.at
        )}.`
      : null,
    record.connection
      ? `Checkout from IP address ${record.connection.ip} (${record.connection.userAgent}), ${day(
          record.listingAt
        )}.`
      : 'The IP address of the checkout was not saved.',
    `Payment confirmed: ${day(record.payment?.paidAt)}.`,
  ]);

const weightWords = evidence => {
  const audit = evidence[suite.weight.key];
  const typed = evidence[antiScam.weight.key];
  const out = audit?.outboundOz ?? typed?.outboundWeightOz;
  const back = audit?.returnOz ?? typed?.returnWeightOz;
  return [
    Number.isFinite(out) ? `Package weight when shipped: ${out} oz` : null,
    Number.isFinite(back) ? `Package weight when returned: ${back} oz` : null,
  ].filter(Boolean);
};

const claimLines = record => {
  const claim = record.evidence[K.claim];
  const check = record.evidence[K.returnCheck];
  const stamp = record.evidence[snapshot.STAMP_CHECK];
  const back = record.evidence[K.returnTracking];
  return [
    claim?.reason && `The buyer's claim on CapeSwap: ${claim.reason}, ${day(claim.at)}`,
    claim?.videoUrl && `Unboxing video link from the buyer: ${claim.videoUrl}`,
    claim && !claim.videoUrl && 'The buyer gave no unboxing video link',
    back?.number && `Return shipped with ${`${back.carrier}`.toUpperCase()} ${back.number}`,
    typeof check?.matches === 'boolean' &&
      `The seller checked the return, ${day(check.at)}: ${
        check.matches ? 'it matches what was sent' : 'it does not match what was sent'
      }`,
    check?.note && `The seller's words: "${check.note}"`,
    check?.videoUrl && `The seller's video of the return: ${check.videoUrl}`,
    stamp?.result === 'mismatch' &&
      'The factory stamp in the photo for the return differs from the one photographed before shipping',
    stamp?.result === 'match' &&
      'The factory stamp in the photo for the return matches the one photographed before shipping',
  ].filter(Boolean);
};

const wholeStory = (record, transactionId) => {
  const s = shippingOf(record);
  return lines([
    `CapeSwap order ${transactionId}`,
    `Paid by the buyer: ${dollars(record.payment?.payinTotal)}`,
    '',
    'Order history:',
    ...record.steps.map(step => `- ${day(step.at)}: ${stepName(step.step)}`),
    '',
    'Shipping:',
    s.number ? `- ${s.carrier} ${s.number}` : '- No tracking number saved',
    s.byCapeSwapLabel && '- Shipped with a prepaid label CapeSwap made for this address',
    s.signature && '- The label asked the carrier for a signature on delivery',
    s.deliveredAt && `- Carrier tracking says delivered: ${day(s.deliveredAt)}`,
    ...weightWords(record.evidence).map(w => `- ${w}`),
    '',
    ...(claimLines(record).length
      ? ['Claim and return:', ...claimLines(record).map(c => `- ${c}`)]
      : ['No claim was opened on CapeSwap.']),
    '',
    record.source === 'record'
      ? `This comes from the order record CapeSwap kept as the order went along (${
          record.entries
        } dated entries, each one tied to the entry before by its SHA-256 fingerprint${
          record.intact ? '; the chain is complete' : ''
        }).`
      : 'This comes from the order as it is saved today.',
  ]);
};

/**
 * Stripe's text fields. Empty ones are left out.
 */
const evidenceTexts = (record, transactionId) => {
  const s = shippingOf(record);
  const all = {
    product_description: productText(record),
    customer_name: record.payment?.buyer?.name,
    customer_email_address: record.payment?.buyer?.email,
    customer_purchase_ip: record.connection?.ip,
    shipping_address: addressWords(record.payment?.shippingDetails),
    shipping_carrier: s.carrier,
    shipping_tracking_number: s.number,
    shipping_date: s.shippedAt ? s.shippedAt.slice(0, 10) : '',
    access_activity_log: accountText(record),
    uncategorized_text: wholeStory(record, transactionId),
  };
  return Object.keys(all).reduce((kept, name) => {
    const value = `${all[name] || ''}`.trim().slice(0, TEXT_MAX);
    return value ? { ...kept, [name]: value } : kept;
  }, {});
};

// ---------------------------------------------------------------- the files

const SLOT_WORDS = {
  lotCode: 'the factory stamp',
  seal: 'the seal',
  barcode: 'the barcode',
  edition: 'the edition number',
};

// Every photo that could go in, the most telling first. The size limit cuts the end of the list.
const picturesOf = record => {
  const e = record.evidence;
  const found = [];
  const add = (doc, key, caption, rank) => {
    if (typeof key === 'string' && key) {
      found.push({ doc, key, caption, rank, copy: record.files[key] || null });
    }
  };
  const box = e[K.boxPhotos]?.photos || {};
  Object.keys(box).forEach(slot =>
    add(
      'shipping',
      box[slot]?.photoKey,
      `Before shipping, sealed box: ${SLOT_WORDS[slot] || slot}. Saved ${day(box[slot]?.at)}`,
      slot === 'lotCode' ? 1 : slot === 'seal' ? 2 : ['front', 'back'].includes(slot) ? 4 : 7
    )
  );
  const packing = e[antiSwap.keys.packingPhotos]?.photos || {};
  Object.keys(packing).forEach(slot =>
    add(
      'shipping',
      packing[slot]?.photoKey,
      `Before shipping, packing photo: ${slot}. Saved ${day(packing[slot]?.at)}`,
      4
    )
  );
  add(
    'shipping',
    e[SHIP_PHOTO_KEY]?.photoKey,
    `The packed parcel before shipping. Saved ${day(e[SHIP_PHOTO_KEY]?.takenAt)}`,
    5
  );
  const stamp = e[suite.lotCode.returnKey]?.photo;
  add(
    'return',
    stamp?.photoKey,
    `The buyer's photo of the factory stamp. Saved ${day(stamp?.at)}`,
    1
  );
  (e[K.returnCheck]?.photos || []).forEach((p, i) =>
    add('return', p?.photoKey, `The seller's photo ${i + 1} of the return. Saved ${day(p?.at)}`, 3)
  );
  const claimPhotos = e[DISPUTE_PHOTOS_KEY];
  (Array.isArray(claimPhotos) ? claimPhotos : []).forEach((p, i) =>
    add('return', p?.photoKey, `The buyer's claim photo ${i + 1}. Saved ${day(p?.addedAt)}`, 6)
  );
  record.listingPhotos.forEach((p, i) => {
    if (p.file) {
      found.push({
        doc: 'receipt',
        key: p.file,
        copy: { file: p.file, sha256: p.sha256 },
        caption: `Photo ${i + 1} of the listing, as shown to the buyer.`,
        rank: i < 2 ? 3 : 8,
      });
    }
  });
  return found.sort((a, b) => a.rank - b.rank);
};

const DOCS = {
  receipt: { field: 'receipt', title: 'Order and listing' },
  shipping: { field: 'shipping_documentation', title: 'Shipping and photos before shipping' },
  messages: { field: 'customer_communication', title: 'Messages' },
  return: { field: 'uncategorized_file', title: 'Claim and return' },
};

/**
 * The PDFs, as big as Stripe allows.
 *
 * @returns {Promise<{ files: Array<{ name, field, title, pages, bytes }>, leftOut: number }>}
 */
const evidenceFiles = async (record, transactionId, { env = process.env, transport } = {}) => {
  const pictures = picturesOf(record);
  let room = FILES_MAX_BYTES;
  let placed = 0;
  for (const picture of pictures) {
    let bytes = null;
    if (placed < MAX_PICTURES && room > 0) {
      try {
        bytes = await storage.readStoredBytes(picture.copy?.file || picture.key, {
          env,
          transport,
        });
      } catch (e) {
        bytes = null;
      }
    }
    if (bytes && bytes.length < room) {
      picture.bytes = bytes;
      room -= bytes.length;
      placed += 1;
    }
  }
  let leftOut = 0;
  const addPictures = (pdf, doc) =>
    pictures
      .filter(p => p.doc === doc)
      .forEach(p => {
        const words = `${p.caption}${p.copy?.sha256 ? ` SHA-256 ${p.copy.sha256}` : ''}`;
        if (!p.bytes || !pdf.picture(p.bytes, words)) {
          leftOut += 1;
          pdf.text(`${words} (The picture itself isn't in this file.)`, { size: 9 });
        }
      });

  const make = name =>
    createPdf({ title: `CapeSwap order ${transactionId} - ${DOCS[name].title}` });
  const made = [];
  const keep = (name, pdf) =>
    made.push({ name, ...DOCS[name], pages: pdf.pages(), bytes: pdf.finish() });

  const receipt = make('receipt');
  receipt.heading('Order');
  receipt.text(
    lines([
      `Order ${transactionId}`,
      `Payment confirmed: ${day(record.payment?.paidAt)}`,
      `Paid by the buyer: ${dollars(record.payment?.payinTotal)}`,
      ...(record.payment?.lineItems || [])
        .filter(l => (l.includeFor || ['customer']).includes('customer'))
        .map(l => `- ${`${l.code}`.replace('line-item/', '')}: ${dollars(l.lineTotal)}`),
      `Ship to: ${addressWords(record.payment?.shippingDetails) || 'not saved'}`,
      accountText(record),
    ])
  );
  receipt.heading('The listing the buyer saw');
  receipt.text(productText(record) || 'Not saved.');
  const questions = record.listing?.questions || [];
  if (questions.length) {
    receipt.heading('Public questions and answers before the purchase');
    questions.forEach(q =>
      receipt.text(lines([`Q: ${q.question || ''}`, q.answer ? `A: ${q.answer}` : 'No answer.']))
    );
  }
  addPictures(receipt, 'receipt');
  keep('receipt', receipt);

  const shipping = make('shipping');
  shipping.heading('Order history and shipping');
  shipping.text(wholeStory(record, transactionId));
  shipping.heading('Photos the seller saved before shipping');
  if (!pictures.some(p => p.doc === 'shipping')) {
    shipping.text('None were saved.');
  }
  addPictures(shipping, 'shipping');
  keep('shipping', shipping);

  if (record.messages.length) {
    const pdf = make('messages');
    pdf.heading('Messages about this order');
    const sorted = [...record.messages].sort((a, b) => `${a.at}`.localeCompare(`${b.at}`));
    sorted.forEach((m, i) => {
      if (pdf.pages() > MAX_MESSAGE_PAGES) {
        return;
      }
      const who = { buyer: 'Buyer', seller: 'Seller' }[m.by] || 'CapeSwap';
      pdf.text(`${who}, ${day(m.at)}`, { font: 'F2', size: 9, after: 0 });
      pdf.text(m.text, { after: 8 });
      if (pdf.pages() > MAX_MESSAGE_PAGES && i < sorted.length - 1) {
        pdf.text(`${sorted.length - 1 - i} later messages are not in this file.`);
      }
    });
    keep('messages', pdf);
  }

  if (claimLines(record).length || pictures.some(p => p.doc === 'return')) {
    const pdf = make('return');
    pdf.heading('Claim and return on CapeSwap');
    claimLines(record).forEach(c => pdf.text(c));
    addPictures(pdf, 'return');
    keep('return', pdf);
  }
  return { files: made, leftOut };
};

module.exports = {
  recordOf,
  fromVault,
  evidenceTexts,
  evidenceFiles,
  shippingOf,
  DOCS,
  FILES_MAX_BYTES,
};
