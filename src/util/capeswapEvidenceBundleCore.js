/**
 * CapeSwap anti-swap round 2, gap 4: one order's evidence as plain text, for an admin to paste
 * into a Stripe dispute answer (/admin/claims/evidence/:id). Works on the server's answer from
 * /api/capeswap/admin/evidence-bundle. CommonJS, so tests can use it without a browser.
 *
 * Plain facts only: what was saved, and when. No promises, and none of the words CapeSwap never
 * uses about items or sellers.
 */

const STEP_NAMES = {
  'transition/request-payment': 'Order placed',
  'transition/confirm-payment': 'Payment confirmed',
  'transition/mark-delivered': 'Seller marked shipped',
  'transition/operator-mark-delivered': 'Marked shipped by CapeSwap',
  'transition/operator-mark-carrier-delivered': 'Carrier delivered',
  'transition/mark-received': 'Buyer marked received',
  'transition/dispute': 'Buyer opened a claim',
  'transition/operator-dispute': 'Claim opened by CapeSwap',
  'transition/auto-complete': 'Order completed',
  'transition/complete': 'Order completed',
  'transition/cancel': 'Cancelled',
};

const stepName = transition =>
  STEP_NAMES[transition] ||
  `${transition || ''}`
    .replace(/^transition\//, '')
    .replace(/-/g, ' ')
    .replace(/^./, c => c.toUpperCase());

const dollars = cents =>
  Number.isInteger(cents)
    ? `$${(cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
    : '';

const day = iso => {
  if (!iso) {
    return '';
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : `${d
        .toISOString()
        .slice(0, 16)
        .replace('T', ' ')} UTC`;
};

const fingerprintLine = record => {
  if (!record) {
    return '';
  }
  const parts = [];
  if (record.original?.sha256) {
    parts.push(`original file SHA-256 ${record.original.sha256}`);
  }
  if (record.received?.sha256) {
    parts.push(`received SHA-256 ${record.received.sha256}`);
  }
  return parts.length ? ` (${parts.join('; ')})` : '';
};

/**
 * The text.
 *
 * @param {Object?} bundle the server's answer
 * @returns {string}
 */
// Where a package weight came from (anti-scam layer 1)
const WEIGHT_SOURCES = {
  label: 'the shipping label',
  'seller-receipt': "the seller's drop-off receipt",
  'buyer-receipt': "the buyer's drop-off receipt",
  'seller-arrival': "the seller's scale when the return arrived",
};
const weightSourceName = source => WEIGHT_SOURCES[source] || 'recorded';

const stripeSummaryOf = bundle => {
  if (!bundle?.order) {
    return '';
  }
  const { order, timeline = [], shipping = {}, evidence = {}, claimText = {} } = bundle;
  const lines = [];
  const add = line => lines.push(line);
  add(`CapeSwap order ${order.id}`);
  add(`Item: ${order.title || ''}`);
  if (Number.isInteger(order.payinTotal?.amount)) {
    add(`Paid by buyer: ${dollars(order.payinTotal.amount)} ${order.payinTotal.currency || 'USD'}`);
  }
  add(`Placed: ${day(order.createdAt)}`);
  add('');
  add('Order history:');
  timeline.forEach(t => add(`- ${day(t.at)}: ${stepName(t.transition)}`));

  const packing = evidence.packingPhotos;
  const box = evidence.boxPhotos;
  const savedBox = (box?.slots || []).filter(s => s.saved);
  const savedPacking = (packing?.slots || []).filter(s => s.saved);
  if (savedBox.length || savedPacking.length || shipping.shipPhoto) {
    add('');
    add('Photos the seller saved before shipping:');
    savedBox.forEach(s => add(`- Sealed box, ${s.slot}${fingerprintLine(s.record)}`));
    if (box?.sticker) {
      add(`- Seal sticker number on the box: ${box.sticker}`);
    }
    savedPacking.forEach(s =>
      add(`- Packing photo, ${s.slot}, ${day(s.at)}${fingerprintLine(s.record)}`)
    );
    if (packing?.tag) {
      add(`- Numbered tamper tag on the item: ${packing.tag}`);
    }
    if (shipping.shipPhoto) {
      add(
        `- Photo of the packed parcel with code ${shipping.shipPhoto.code || ''}, ${day(
          shipping.shipPhoto.takenAt
        )}`
      );
    }
  }

  add('');
  add('Shipping:');
  if (shipping.address) {
    const a = shipping.address;
    add(
      `- Shipped to the buyer's address: ${[a.line1, a.line2, a.city, a.state, a.postalCode]
        .filter(Boolean)
        .join(', ')}`
    );
  }
  if (shipping.label) {
    add(
      `- CapeSwap shipping label: ${shipping.label.carrier || ''} ${shipping.label.trackingNumber ||
        ''}`
    );
  }
  if (shipping.sellerTracking?.number) {
    add(
      `- Tracking: ${shipping.sellerTracking.carrier || ''} ${
        shipping.sellerTracking.number
      }`.trim()
    );
  }
  if (order.signatureRule) {
    add('- Order of $500 or more: shipped with signature confirmation and full-value insurance');
  }
  // Anti-scam layer 1: the outbound weight
  const weights = evidence.weights;
  if (weights && Number.isFinite(weights.outboundWeightOz)) {
    add(
      `- Package weight when shipped: ${weights.outboundWeightOz} oz (${weightSourceName(
        weights.outboundSource
      )})`
    );
  }
  const delivered = timeline.find(t =>
    ['transition/operator-mark-carrier-delivered', 'transition/mark-received'].includes(
      t.transition
    )
  );
  if (delivered) {
    add(`- Delivered: ${day(delivered.at)}`);
  }

  if (claimText.reason || claimText.reasonType) {
    add('');
    add("Buyer's claim:");
    if (claimText.reasonType) {
      add(`- Reason chosen: ${claimText.reasonType}`);
    }
    if (claimText.reason) {
      add(`- In the buyer's words: "${claimText.reason}"`);
    }
    add(
      claimText.videoUrl
        ? `- Unboxing video link the buyer gave: ${claimText.videoUrl}`
        : '- The buyer gave no unboxing video link'
    );
  }

  // Anti-scam layer 2: the numbers saved on the order at checkout
  const numbers = evidence.lockedNumbers;
  if (numbers) {
    add('');
    add(`Numbers on the item, saved on the order at checkout (${day(numbers.lockedAt)}):`);
    if (numbers.certNumber) {
      add(
        `- Grading certificate: ${[numbers.certCompany, numbers.certNumber]
          .filter(Boolean)
          .join(' ')}`
      );
    }
    if (Number.isFinite(numbers.editionNumber)) {
      add(
        `- Edition number: ${numbers.editionNumber}${
          Number.isFinite(numbers.editionSize) ? `/${numbers.editionSize}` : ''
        }`
      );
    }
    if (numbers.serialOrBarcode) {
      add(`- Serial number or barcode: ${numbers.serialOrBarcode}`);
    }
  }

  const check = evidence.returnCheck;
  const tracking = evidence.returnTracking;
  const returnLabel = evidence.returnLabel?.capeswap;
  const returnWeight =
    weights && Number.isFinite(weights.returnWeightOz) ? weights.returnWeightOz : null;
  if (tracking || check || returnLabel || returnWeight != null) {
    add('');
    add('Return:');
    if (returnLabel) {
      add(
        `- Returned on a prepaid label CapeSwap made: ${returnLabel.carrier ||
          ''} ${returnLabel.trackingNumber || ''}`.trim()
      );
    }
    if (returnWeight != null) {
      add(
        `- Package weight on return: ${returnWeight} oz (${weightSourceName(weights.returnSource)})`
      );
      if (weights.weightMismatchFlag) {
        add(
          `- The return weighed ${Math.abs(weights.diffOz)} oz (${weights.diffPercent}%) ${
            weights.diffOz < 0 ? 'less' : 'more'
          } than the package that was shipped`
        );
      }
    }
    if (tracking) {
      add(`- Return tracking: ${tracking.carrier || ''} ${tracking.number || ''}`.trim());
      if (tracking.deliveredAt) {
        add(`- Return delivered to the seller: ${day(tracking.deliveredAt)}`);
      }
    }
    if (check) {
      add(
        `- Seller's inspection (${day(check.at)}): ${
          check.matches === false
            ? 'the returned item does not match what was shipped'
            : check.matches === true
            ? 'the returned item matches what was shipped'
            : 'no answer yet'
        }`
      );
      if (check.note) {
        add(`- Seller's note: "${check.note}"`);
      }
      if (check.videoUrl) {
        add(`- Seller's inspection video: ${check.videoUrl}`);
      }
      (check.photos || []).forEach((p, i) =>
        add(`- Inspection photo ${i + 1}, ${day(p.at)}${fingerprintLine(p.record)}`)
      );
    }
  }
  add('');
  add('Photos and files are attached separately. Fingerprints (SHA-256) identify each file.');
  return lines.join('\n');
};

module.exports = { stepName, stripeSummaryOf };
