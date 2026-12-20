#!/usr/bin/env node
/**
 * Builds ext/sealed-protection/default-purchase from ext/klarna/default-purchase (what Sharetribe
 * Dev runs as default-purchase version 7, alias klarna-1, which already has every step of the
 * other aliases): the same file, plus the sealed item protection changes. Nothing else changes.
 *
 *   node ext/sealed-protection/tools/make-claims-process.js            writes the real folder
 *   node ext/sealed-protection/tools/make-claims-process.js --test <dir>
 *        writes a test copy to <dir> with minutes instead of days (staging tests only, alias
 *        default-purchase/claims-test, never on Live)
 *
 * The changes:
 *   1. "mark-delivered", "dispute" and "dispute-after-carrier-delivered" become server-only
 *      (privileged), so CapeSwap's server checks them first: the sealed box photos before a
 *      sealed order ships, and the unboxing video in a sealed item's claim.
 *   2. The return steps of src/util/capeswapClaimsCore.js (STEPS), with their timers.
 *   3. Their emails (templates purchase-claim-*), and one sealed-item line in the "shipped" and
 *      "delivered" emails.
 *
 * Before running it, check that the Klarna folder still is what Dev runs:
 *   sharetribe process pull --process default-purchase --alias klarna-1 --path <folder> -m <dev>
 */
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const claimsCore = require(path.join(REPO, 'src/util/capeswapClaimsCore'));
const settings = require(path.join(REPO, 'src/config/configSealedProtection'));

const args = process.argv.slice(2);
const isTest = args[0] === '--test';
const BASE = path.join(REPO, 'ext', 'klarna', 'default-purchase');
const OUT = isTest ? path.resolve(args[1] || '') : path.join(REPO, 'ext', 'sealed-protection', 'default-purchase');
if (isTest && !args[1]) {
  console.error('Usage: make-claims-process.js --test <dir>');
  process.exit(1);
}

// The test copy: one day becomes this many minutes
const TEST_MINUTES_PER_DAY = 3;
const periodOf = days => (isTest ? `PT${days * TEST_MINUTES_PER_DAY}M` : `P${days}D`);

const A_PAYOUT = '{:name :action/stripe-create-payout}';
const A_REFUND = [
  '{:name :action/calculate-full-refund}',
  '{:name :action/stripe-refund-payment}',
  ';; Keep this action last in the list of actions for',
  ';; the transition',
  '{:name :action/cancel-stock-reservation}',
];

const ACTOR = {
  customer: ':actor.role/customer',
  provider: ':actor.role/provider',
  operator: ':actor.role/operator',
};

// ---------------------------------------------------------------- the process file

const transitionEdn = name => {
  const step = claimsCore.STEPS[name];
  const short = name.replace(/^transition\//, '');
  const lines = [`  {:name :transition/${short},`];
  if (step.by === 'timer') {
    lines.push(
      '   :at',
      '   {:fn/plus',
      `    [{:fn/timepoint [:time/first-entered-state :state/${step.from}]}`,
      `     {:fn/period ["${periodOf(step.after)}"]}]},`
    );
  } else {
    lines.push(`   :actor ${ACTOR[step.by]},`);
  }
  if (step.privileged) {
    lines.push('   :privileged? true,');
  }
  if (step.money === 'payout') {
    lines.push(`   :actions [${A_PAYOUT}],`);
  } else if (step.money === 'refund') {
    lines.push('   :actions', `   [${A_REFUND[0]}`, ...A_REFUND.slice(1).map(l => `    ${l}`));
    lines[lines.length - 1] = `${lines[lines.length - 1]}],`;
  } else {
    lines.push('   :actions [],');
  }
  lines.push(`   :from :state/${step.from},`, `   :to :state/${step.to}}`);
  return lines.join('\n');
};

// Who gets which email after each new step
const EMAILS = [
  ['operator-approve-return', 'customer', 'purchase-claim-return-approved-customer'],
  ['operator-approve-return', 'provider', 'purchase-claim-return-approved-provider'],
  ['add-return-label', 'customer', 'purchase-claim-return-label-ready-customer'],
  ['operator-add-return-label', 'customer', 'purchase-claim-return-label-ready-customer'],
  ['operator-add-return-label', 'provider', 'purchase-claim-return-label-added-provider'],
  ['expire-return-label', 'customer', 'purchase-claim-in-review-customer'],
  ['expire-return-label', 'provider', 'purchase-claim-return-label-missed-provider'],
  ['mark-return-shipped', 'provider', 'purchase-claim-return-shipped-provider'],
  ['expire-return-shipping', 'customer', 'purchase-claim-return-not-shipped-customer'],
  ['expire-return-shipping', 'provider', 'purchase-claim-return-not-shipped-provider'],
  ['operator-mark-return-delivered', 'provider', 'purchase-claim-return-delivered-provider'],
  ['operator-mark-return-delivered', 'customer', 'purchase-claim-return-delivered-customer'],
  ['mark-return-received', 'provider', 'purchase-claim-return-delivered-provider'],
  ['mark-return-received', 'customer', 'purchase-claim-return-delivered-customer'],
  ['expire-return-delivery', 'customer', 'purchase-claim-in-review-customer'],
  ['expire-return-delivery', 'provider', 'purchase-claim-in-review-provider'],
  ['refund-after-return-check', 'customer', 'purchase-claim-refunded-customer'],
  ['refund-after-return-check', 'provider', 'purchase-claim-refunded-provider'],
  ['auto-refund-after-return-check', 'customer', 'purchase-claim-refunded-customer'],
  ['auto-refund-after-return-check', 'provider', 'purchase-claim-refunded-provider'],
  ['decline-return', 'customer', 'purchase-claim-return-declined-customer'],
  ['decline-return', 'provider', 'purchase-claim-in-review-provider'],
  ['operator-deny-after-return', 'customer', 'purchase-claim-denied-after-return-customer'],
  ['operator-deny-after-return', 'provider', 'purchase-claim-denied-after-return-provider'],
  ['operator-refund-after-return', 'customer', 'purchase-claim-refunded-customer'],
  ['operator-refund-after-return', 'provider', 'purchase-claim-refunded-provider'],
  ['auto-refund-from-return-review', 'customer', 'purchase-claim-refunded-customer'],
  ['auto-refund-from-return-review', 'provider', 'purchase-claim-refunded-provider'],
];

const notificationEdn = ([step, to, template]) =>
  [
    `  {:name :notification/${step}-to-${to},`,
    `   :on :transition/${step},`,
    `   :to ${ACTOR[to]},`,
    `   :template :${template}}`,
  ].join('\n');

const HEADER = `;; CapeSwap sealed item protection (switch SEALED_PROTECTION): PREPARED, see
;; ext/sealed-protection/README.md. ${isTest ? 'TEST COPY: one day is ' + TEST_MINUTES_PER_DAY + ' minutes. Staging only, never Live.' : ''}
;;
;; This is ext/klarna/default-purchase (Dev's version 7, alias klarna-1, which has every step of
;; release-1, offers-1 and offers-2 too), made by a script (ext/sealed-protection/tools/
;; make-claims-process.js), with:
;;   - mark-delivered, dispute and dispute-after-carrier-delivered made server-only (privileged),
;;     so CapeSwap's server checks the sealed box photos and the unboxing video first;
;;   - the return steps after the two "CapeSwap claims" marks (src/util/capeswapClaimsCore.js):
;;     no refund until the item is back and the seller checked it.
`;

const PRIVILEGED_OLD = claimsCore.CHECKED_OLD_STEPS.map(n => n.replace(/^transition\//, ''));

const makeProcess = text => {
  // 1. The old header comment goes; ours replaces it
  const body = text.replace(/^(;;[^\n]*\n)+/, '');
  // 2. The three checked steps become privileged
  let out = body;
  PRIVILEGED_OLD.forEach(short => {
    const pattern = new RegExp(
      `(\\{:name :transition/${short},\\n   :actor :actor\\.role/(?:provider|customer),\\n)`
    );
    if (!pattern.test(out)) {
      throw new Error(`Step not found: ${short}`);
    }
    out = out.replace(pattern, '$1   :privileged? true,\n');
  });
  // 3. The new steps, at the end of the transitions list
  const notificationsAt = out.indexOf('\n :notifications');
  if (notificationsAt < 0) {
    throw new Error('No :notifications');
  }
  const transitionsEnd = out.lastIndexOf(']', notificationsAt);
  const newSteps = claimsCore.STEP_NAMES.map(transitionEdn).join('\n');
  out =
    out.slice(0, transitionsEnd) +
    '\n  ;; ===== CapeSwap claims (switch SEALED_PROTECTION): every step below is new =====\n' +
    newSteps +
    out.slice(transitionsEnd);
  // 4. The new emails, at the end of the notifications list
  const end = out.lastIndexOf(']}');
  const newEmails = EMAILS.map(notificationEdn).join('\n');
  out =
    out.slice(0, end) +
    '\n  ;; ===== CapeSwap claims (switch SEALED_PROTECTION): every email below is new =====\n' +
    newEmails +
    out.slice(end);
  return HEADER + out;
};

// ---------------------------------------------------------------- the emails

const P_STYLE = 'font-size:16px;line-height:1.4;margin:16px 0;color:#484848';
const P_BOLD = `${P_STYLE};font-weight:700`;
const BUTTON_COLOR =
  '{{asset "design/branding.json" "marketplaceColors.notificationPrimaryButton" "#6938EF"}}';

// Sharetribe refuses a template whose text has a plain double quote in it ("Invalid mail
// templates"), so the script stops before writing one
const tAttr = (key, text, vars = '') => {
  if (/"/.test(`${key}${text}`)) {
    throw new Error(`Email text with a double quote: ${key}`);
  }
  return `{{t "${key}" "${text}"${vars ? ` ${vars}` : ''}}}`;
};

/**
 * One email in the style of the other order emails.
 * parts: [{ key, text, vars?, bold?, ifRunAt? }]
 */
const emailHtml = ({ name, title, parts }) => {
  const key = part => `CapeSwapEmails.Claims.${name}.${part}`;
  const paragraphs = parts
    .map(p => {
      const line = `                <p style="${p.bold ? P_BOLD : P_STYLE}">${tAttr(
        key(p.key),
        p.text,
        p.vars
      )}</p>`;
      if (p.ifRunAt) {
        const other = p.elseText
          ? `\n                {{else}}\n                <p style="${p.bold ? P_BOLD : P_STYLE}">${tAttr(
              key(`${p.key}NoDate`),
              p.elseText,
              p.elseVars || ''
            )}</p>`
          : '';
        return `                {{#if delayed-transition.run-at}}\n${line}${other}\n                {{/if}}`;
      }
      return line;
    })
    .join('\n');
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en">
  {{set-translations (asset "content/email-texts.json")}}
  {{set-locale (asset "general/localization.json" "locale" "en_US")}}
  {{set-timezone "America/New_York"}}
  <head>
    <meta http-equiv="Content-Type" content="text/html charset=UTF-8" />
  </head>{{#with transaction}}
  <table style="background-color:#FFF;margin:0 auto;padding:24px 12px 0;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif" align="center" border="0" cellPadding="0" cellSpacing="0" role="presentation" width="100%">
    <tbody>
      <tr>
        <td>
          <table align="center" role="presentation" cellSpacing="0" cellPadding="0" border="0" width="100%" style="max-width:600px;margin:0 auto">
            <tr style="width:100%">
              <td>
                <h1 style="color:#484848;font-size:26px;line-height:1.3;font-weight:700">${tAttr(
                  key('Title'),
                  title
                )}</h1>
${paragraphs}
                <table style="padding:16px 0 0" align="center" border="0" cellPadding="0" cellSpacing="0" role="presentation" width="100%">
                  <tbody>
                    <tr>
                      <td><a href="{{marketplace.url}}/order/{{url-encode id}}/" target="_blank" style="color:#FFF;background-color:${BUTTON_COLOR};border-radius:4px;font-size:15px;text-decoration:none;text-align:center;display:inline-block;min-width:210px;padding:16px 32px;line-height:120%;max-width:100%">${tAttr(
                        'CapeSwapEmails.Claims.Cta',
                        'View order details'
                      )}</a>
                        <div>
                          <p style="font-size:14px;line-height:1.5;margin:16px 0;color:#484848">{{t "TransactionEmails.AccessibleLinkText" "Can't click the button? Here's a link for your convenience:"}} <a target="_blank" style="color:${BUTTON_COLOR};text-decoration:none" href="{{marketplace.url}}/order/{{url-encode id}}/">{{marketplace.url}}/order/{{url-encode id}}/</a></p>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
                {{/with}}
                <div>
                  <hr style="width:100%;border:none;border-top:1px solid #eaeaea;border-color:#E1E1E1;margin:20px 0" />
                  <p style="font-size:12px;line-height:15px;margin:0 auto;color:#b7b7b7;text-align:left;margin-bottom:50px">{{t "TransactionEmails.MembershipParagraph" "You're a member of {marketplaceName}. If you no longer want to receive these emails, please contact {marketplaceName} team." marketplaceName=marketplace.name }}</p>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </tbody>
  </table>
</html>
`;
};

const T = 'listingTitle=listing.title';
const D = 'date=delayed-transition.run-at';
const DATE = '{date,date,::MMMdjmmz}';
const d = settings.days;

// The emails, in plain words. Keys: CapeSwapEmails.Claims.<name>.<part>
const TEMPLATES = {
  'purchase-claim-return-approved-customer': {
    name: 'ReturnApprovedCustomer',
    subject: 'Your claim for {listingTitle} is approved for a return',
    title: 'Your claim is approved for a return',
    parts: [
      { key: 'Label', text: `The seller adds a prepaid return label to the order within ${d.returnLabel} days. We'll email you when it's ready.` },
      { key: 'Ship', text: `Then ship the item back within ${d.returnShip} days, with tracking, in the condition it arrived.` },
      { key: 'Refund', text: "You're refunded once the item is back and the seller has checked it." },
    ],
  },
  'purchase-claim-return-approved-provider': {
    name: 'ReturnApprovedProvider',
    subject: 'Add a return label for {listingTitle}',
    title: 'Add a prepaid return label',
    parts: [
      { key: 'Approved', text: 'CapeSwap approved the claim on {listingTitle} for a return.', vars: T },
      { key: 'LabelBy', text: `Add a prepaid return label on the order page by ${DATE}.`, vars: D, bold: true, ifRunAt: true, elseText: `Add a prepaid return label on the order page within ${d.returnLabel} days.` },
      { key: 'Hold', text: 'Your payout stays on hold until the return is checked.' },
    ],
  },
  'purchase-claim-return-label-ready-customer': {
    name: 'ReturnLabelReadyCustomer',
    subject: 'Your return label for {listingTitle} is ready',
    title: 'Your return label is ready',
    parts: [
      { key: 'Download', text: 'Download the prepaid return label from the order page.' },
      { key: 'ShipBy', text: `Ship it back by ${DATE}, then add the tracking number on the order page.`, vars: D, bold: true, ifRunAt: true, elseText: `Ship it back within ${d.returnShip} days, then add the tracking number on the order page.` },
      { key: 'Late', text: "If it isn't shipped in time, the claim closes and the seller is paid." },
    ],
  },
  'purchase-claim-return-label-added-provider': {
    name: 'ReturnLabelAddedProvider',
    subject: 'A return label was added for {listingTitle}',
    title: 'CapeSwap added the return label',
    parts: [
      { key: 'Added', text: 'CapeSwap added the return label for {listingTitle}. The buyer now has ' + d.returnShip + ' days to ship it back.', vars: T },
    ],
  },
  'purchase-claim-return-label-missed-provider': {
    name: 'ReturnLabelMissedProvider',
    subject: 'No return label was added for {listingTitle}',
    title: 'No return label was added in time',
    parts: [
      { key: 'Missed', text: `No return label was added within ${d.returnLabel} days. CapeSwap is now reviewing the claim.` },
      { key: 'Hold', text: 'Your payout stays on hold until CapeSwap decides.' },
    ],
  },
  'purchase-claim-return-shipped-provider': {
    name: 'ReturnShippedProvider',
    subject: 'The return of {listingTitle} is on its way',
    title: 'The return is on its way',
    parts: [
      { key: 'Shipped', text: 'The buyer shipped {listingTitle} back. The tracking number is on the order page.', vars: T },
      { key: 'Film', text: 'When it arrives, film yourself opening the package in one unbroken video. You have ' + d.returnCheck + ' days after delivery to say whether it matches what you sent.' },
    ],
  },
  'purchase-claim-return-not-shipped-customer': {
    name: 'ReturnNotShippedCustomer',
    subject: 'Your claim for {listingTitle} is closed',
    title: 'Your claim is closed',
    parts: [
      { key: 'Closed', text: `The return wasn't shipped within ${d.returnShip} days, so the claim is closed and the seller is paid.` },
    ],
  },
  'purchase-claim-return-not-shipped-provider': {
    name: 'ReturnNotShippedProvider',
    subject: 'The claim on {listingTitle} is closed',
    title: 'The claim is closed',
    parts: [
      { key: 'Closed', text: `The buyer didn't ship the return within ${d.returnShip} days. The claim is closed and your payout is on its way.` },
    ],
  },
  'purchase-claim-return-delivered-provider': {
    name: 'ReturnDeliveredProvider',
    subject: 'The return of {listingTitle} arrived',
    title: 'Check the return',
    parts: [
      { key: 'Arrived', text: 'The return of {listingTitle} arrived.', vars: T },
      { key: 'Film', text: 'Open it on video, in one unbroken take, or take photos as you open it.' },
      { key: 'ChooseBy', text: `Then choose “It matches what I sent” or “It doesn’t match” on the order page by ${DATE}.`, vars: D, bold: true, ifRunAt: true, elseText: `Then choose on the order page within ${d.returnCheck} days.` },
      { key: 'NoAnswer', text: "If you don't choose in time, the buyer is refunded." },
    ],
  },
  'purchase-claim-return-delivered-customer': {
    name: 'ReturnDeliveredCustomer',
    subject: 'Your return of {listingTitle} arrived',
    title: 'Your return arrived',
    parts: [
      { key: 'Arrived', text: `The seller has ${d.returnCheck} days to check it. If it matches what they sent, you're refunded.` },
    ],
  },
  'purchase-claim-in-review-customer': {
    name: 'InReviewCustomer',
    subject: 'CapeSwap is reviewing your claim for {listingTitle}',
    title: 'CapeSwap is reviewing your claim',
    parts: [
      { key: 'Review', text: 'CapeSwap is looking at every photo and video on the order. We will email you when we decide.' },
    ],
  },
  'purchase-claim-in-review-provider': {
    name: 'InReviewProvider',
    subject: 'CapeSwap is reviewing the claim on {listingTitle}',
    title: 'CapeSwap is reviewing the claim',
    parts: [
      { key: 'Review', text: 'CapeSwap is looking at every photo and video on the order. We will email you when we decide.' },
      { key: 'Hold', text: 'Your payout stays on hold until then.' },
    ],
  },
  'purchase-claim-return-declined-customer': {
    name: 'ReturnDeclinedCustomer',
    subject: "The seller says the return of {listingTitle} doesn't match",
    title: "The seller says the return doesn't match",
    parts: [
      { key: 'Declined', text: "The seller says the item that came back doesn't match what they sent. CapeSwap is reviewing the seller's box photos, your unboxing video and the seller's return video." },
      { key: 'Decide', text: 'We will email you when we decide.' },
    ],
  },
  'purchase-claim-refunded-customer': {
    name: 'RefundedCustomer',
    subject: 'Your refund for {listingTitle} is on its way',
    title: 'Your refund is on its way',
    parts: [
      { key: 'Refunded', text: 'The return of {listingTitle} was checked, and your full refund is on its way. It can take 5 to 10 business days to show on your statement.', vars: T },
    ],
  },
  'purchase-claim-refunded-provider': {
    name: 'RefundedProvider',
    subject: 'The order for {listingTitle} was refunded',
    title: 'The order was refunded',
    parts: [
      { key: 'Refunded', text: 'The buyer was refunded for {listingTitle} after the return. The item is yours again.', vars: T },
    ],
  },
  'purchase-claim-denied-after-return-customer': {
    name: 'DeniedAfterReturnCustomer',
    subject: 'Your claim for {listingTitle} was denied',
    title: 'Your claim was denied',
    parts: [
      { key: 'Denied', text: "CapeSwap compared the seller's box photos, your unboxing video and the seller's return video. The item that came back doesn't match what was sent, so the claim is denied and the seller is paid." },
      { key: 'Contact', text: 'Questions? Reply to support@capeswap.com.' },
    ],
  },
  'purchase-claim-denied-after-return-provider': {
    name: 'DeniedAfterReturnProvider',
    subject: 'The claim on {listingTitle} was denied',
    title: 'The claim was denied',
    parts: [
      { key: 'Denied', text: 'CapeSwap decided for you. The claim is denied and your payout is on its way.' },
    ],
  },
};

const subjectOf = (name, subject) =>
  `{{set-translations (asset "content/email-texts.json")}}${tAttr(
    `CapeSwapEmails.Claims.${name}.Subject`,
    subject,
    'listingTitle=transaction.listing.title'
  )}`;

// The sealed item line in two existing emails (the buyer's "shipped" and "delivered" emails).
// The order's protected data has capeswapSealed when the buyer ticked the sealed box at checkout.
const SEALED_LINE = `                {{#if protected-data.capeswapSealed}}
                <p style="${P_BOLD}">${tAttr(
  'CapeSwapEmails.Claims.SealedFilm',
  'Factory sealed: before you open it, start filming. Film one unbroken video, starting with the shipping box still closed.'
)}</p>
                {{/if}}
`;
const SEALED_PATCHES = [
  {
    template: 'purchase-order-marked-as-delivered',
    after: '{{/eq}}',
  },
  {
    template: 'purchase-order-carrier-delivered-customer',
    before: '{{t "CapeSwapEmails.CarrierDelivered.CustomerAllGood"',
  },
];

// ---------------------------------------------------------------- write it

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from, { withFileTypes: true }).forEach(entry => {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDir(a, b);
    } else {
      fs.copyFileSync(a, b);
    }
  });
};

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(path.join(BASE, 'templates'), path.join(OUT, 'templates'));
fs.writeFileSync(
  path.join(OUT, 'process.edn'),
  makeProcess(fs.readFileSync(path.join(BASE, 'process.edn'), 'utf8'))
);

const used = new Set(EMAILS.map(e => e[2]));
Object.entries(TEMPLATES).forEach(([template, spec]) => {
  if (!used.has(template)) {
    throw new Error(`Template not used: ${template}`);
  }
  const dir = path.join(OUT, 'templates', template);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${template}-html.html`), emailHtml(spec));
  fs.writeFileSync(path.join(dir, `${template}-subject.txt`), subjectOf(spec.name, spec.subject));
});
used.forEach(template => {
  if (!TEMPLATES[template]) {
    throw new Error(`Template missing: ${template}`);
  }
});

SEALED_PATCHES.forEach(({ template, after, before }) => {
  const file = path.join(OUT, 'templates', template, `${template}-html.html`);
  const html = fs.readFileSync(file, 'utf8');
  const anchor = after || before;
  const at = html.indexOf(anchor);
  if (at < 0 || html.indexOf(anchor, at + 1) >= 0) {
    throw new Error(`Anchor not found once in ${template}`);
  }
  // After: at the start of the next line. Before: at the start of the anchor's own line.
  const insertAt = after ? html.indexOf('\n', at) + 1 : html.lastIndexOf('\n', at) + 1;
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(
    file,
    html.slice(0, insertAt) + SEALED_LINE.replace(/\n/g, eol) + html.slice(insertAt)
  );
});

console.log(
  `Wrote ${path.relative(REPO, OUT) || OUT}: ${claimsCore.STEP_NAMES.length} new steps, ${
    EMAILS.length
  } new email rules, ${Object.keys(TEMPLATES).length} new templates${isTest ? ' (TEST: minutes)' : ''}`
);
