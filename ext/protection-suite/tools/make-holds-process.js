#!/usr/bin/env node
/**
 * Builds ext/protection-suite/default-purchase from ext/sealed-protection/default-purchase (the
 * process with the return steps): the same file, plus the steps that hold a payout or stop an
 * order for a bank dispute (src/util/capeswapHoldStepsCore.js), and their emails. Nothing else
 * changes.
 *
 *   node ext/protection-suite/tools/make-holds-process.js [folder]
 *
 * PREPARED ONLY. The result is on no Sharetribe environment. See ext/protection-suite/README.md.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const holds = require(path.join(REPO, 'src/util/capeswapHoldStepsCore'));

const BASE = path.join(REPO, 'ext', 'sealed-protection', 'default-purchase');
const OUT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(REPO, 'ext', 'protection-suite', 'default-purchase');

const ACTIONS = {
  payout: ['{:name :action/stripe-create-payout}'],
  refund: [
    '{:name :action/calculate-full-refund}',
    '{:name :action/stripe-refund-payment}',
    '{:name :action/cancel-stock-reservation}',
  ],
};

// ---------------------------------------------------------------- the process file

const transitionEdn = name => {
  const { by, after, from, to, money } = holds.STEPS[name];
  return [
    `  {:name :${name},`,
    ...(by === 'timer'
      ? [
          '   :at',
          '   {:fn/plus',
          `    [{:fn/timepoint [:time/first-entered-state :state/${from}]}`,
          `     {:fn/period ["P${after}D"]}]},`,
        ]
      : ['   :actor :actor.role/operator,']),
    `   :actions [${(ACTIONS[money] || []).join('\n    ')}],`,
    `   :from :state/${from},`,
    `   :to :state/${to}}`,
  ].join('\n');
};

// Every freeze step sends the same two emails, so nobody is left wondering
const froze = holds.FREEZE_FROM.map(state => `operator-freeze-from-${state}`);
const held = holds.HOLD_FROM.map(state => `operator-hold-payout-from-${state}`);
const EMAILS = [
  ['operator-review-return', 'customer', 'purchase-claim-in-review-customer'],
  ['operator-review-return', 'provider', 'purchase-claim-in-review-provider'],
  ...held.map(step => [step, 'provider', 'purchase-payout-on-hold-provider']),
  ['operator-release-payout', 'provider', 'purchase-payout-released-provider'],
  ['auto-release-payout', 'provider', 'purchase-payout-released-provider'],
  ...froze.map(step => [step, 'customer', 'purchase-bank-dispute-customer']),
  ...froze.map(step => [step, 'provider', 'purchase-bank-dispute-provider']),
  ['operator-pay-after-bank-dispute', 'provider', 'purchase-payout-released-provider'],
  ['operator-refund-after-bank-dispute', 'customer', 'purchase-claim-refunded-customer'],
  ['operator-refund-after-bank-dispute', 'provider', 'purchase-claim-refunded-provider'],
  ['operator-close-lost-bank-dispute', 'provider', 'purchase-bank-dispute-lost-provider'],
];

const notificationEdn = ([step, to, template]) =>
  [
    `  {:name :notification/${step}-to-${to},`,
    `   :on :transition/${step},`,
    `   :to :actor.role/${to},`,
    `   :template :${template}}`,
  ].join('\n');

const HEADER = `;; CapeSwap protection suite: PREPARED ONLY, see ext/protection-suite/README.md. On no Sharetribe
;; environment. It changes when money moves, so it waits for the developer review.
;;
;; This is ext/sealed-protection/default-purchase, made by a script
;; (ext/protection-suite/tools/make-holds-process.js), with the steps that hold a payout or stop
;; an order for a bank dispute (src/util/capeswapHoldStepsCore.js) and their emails.
`;

const insertBefore = (text, at, added) => text.slice(0, at) + added + text.slice(at);

const makeProcess = text => {
  let out = text.replace(/^(;;[^\n]*\n)+/, '');
  const notificationsAt = out.indexOf('\n :notifications');
  if (notificationsAt < 0) {
    throw new Error('No :notifications');
  }
  const mark = '  ;; ===== CapeSwap protection suite: everything below is new =====\n';
  out = insertBefore(
    out,
    out.lastIndexOf(']', notificationsAt),
    `\n${mark}${holds.STEP_NAMES.map(transitionEdn).join('\n')}`
  );
  out = insertBefore(
    out,
    out.lastIndexOf(']}'),
    `\n${mark}${EMAILS.map(notificationEdn).join('\n')}`
  );
  return HEADER + out;
};

// ---------------------------------------------------------------- the emails

const T = 'listingTitle=listing.title';

// Keys: CapeSwapEmails.Holds.<name>.<part>
const TEMPLATES = {
  'purchase-payout-on-hold-provider': {
    name: 'PayoutOnHoldProvider',
    subject: 'Your payout for {listingTitle} is on hold',
    title: 'Your payout is on hold',
    parts: {
      Hold:
        'CapeSwap is checking the order for {listingTitle}. Your payout waits until the check is done.',
      Next: 'We will email you when it is on its way, or if we need something from you.',
    },
  },
  'purchase-payout-released-provider': {
    name: 'PayoutReleasedProvider',
    subject: 'Your payout for {listingTitle} is on its way',
    title: 'Your payout is on its way',
    parts: {
      Released: 'The check of the order for {listingTitle} is done. Your payout is on its way.',
    },
  },
  'purchase-bank-dispute-customer': {
    name: 'BankDisputeCustomer',
    subject: 'Your bank dispute for {listingTitle}',
    title: 'Your bank is looking at this payment',
    parts: {
      Opened:
        'Your bank opened a dispute for {listingTitle}. Your bank decides it now, so the order and any claim on CapeSwap are stopped until then.',
      Mistake:
        'Was this a mistake? Tell your bank to withdraw it, then write to support@capeswap.com.',
    },
  },
  'purchase-bank-dispute-provider': {
    name: 'BankDisputeProvider',
    subject: "The buyer's bank opened a dispute for {listingTitle}",
    title: "The buyer's bank opened a dispute",
    parts: {
      Opened:
        "The buyer's bank opened a dispute for {listingTitle}. The order is stopped and your payout waits until the bank has decided.",
      Next:
        'CapeSwap sends the bank the photos, tracking and messages of the order. Keep everything you have about it.',
    },
  },
  'purchase-bank-dispute-lost-provider': {
    name: 'BankDisputeLostProvider',
    subject: 'The bank decided the dispute for {listingTitle}',
    title: 'The bank decided for the buyer',
    parts: {
      Lost:
        'The bank gave the buyer the money back for {listingTitle}. The order is closed without a payout. Questions? Reply to support@capeswap.com.',
    },
  },
};

const tAttr = (key, text, vars) => {
  // Sharetribe refuses a template whose text has a plain double quote in it
  if (/"/.test(text)) {
    throw new Error(`Email text with a double quote: ${key}`);
  }
  return `{{t "${key}" "${text}" ${vars}}}`;
};

// The look of the claim emails: everything around their title and paragraphs
const shellOf = () => {
  const name = 'purchase-claim-in-review-provider';
  const html = fs.readFileSync(path.join(BASE, 'templates', name, `${name}-html.html`), 'utf8');
  const h1 = html.match(/( *<h1 style="[^"]*">)[\s\S]*?<\/h1>\n/);
  const p = html.match(/( *<p style="[^"]*">)[\s\S]*?<\/p>\n/);
  const end = html.indexOf('                <table style="padding:16px 0 0"');
  if (!h1 || !p || end < h1.index) {
    throw new Error(`Unexpected email: ${name}`);
  }
  return { before: html.slice(0, h1.index), after: html.slice(end), h1: h1[1], p: p[1] };
};

const emailHtml = (shell, { name, title, parts }) => {
  const key = part => `CapeSwapEmails.Holds.${name}.${part}`;
  const lines = Object.keys(parts).map(k => `${shell.p}${tAttr(key(k), parts[k], T)}</p>\n`);
  return `${shell.before}${shell.h1}${tAttr(key('Title'), title, T)}</h1>\n${lines.join('')}${
    shell.after
  }`;
};

// ---------------------------------------------------------------- write it

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(BASE, 'templates'), path.join(OUT, 'templates'), { recursive: true });
fs.writeFileSync(
  path.join(OUT, 'process.edn'),
  makeProcess(fs.readFileSync(path.join(BASE, 'process.edn'), 'utf8'))
);
const shell = shellOf();
Object.entries(TEMPLATES).forEach(([template, spec]) => {
  const dir = path.join(OUT, 'templates', template);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${template}-html.html`), emailHtml(shell, spec));
  fs.writeFileSync(
    path.join(dir, `${template}-subject.txt`),
    `{{set-translations (asset "content/email-texts.json")}}${tAttr(
      `CapeSwapEmails.Holds.${spec.name}.Subject`,
      spec.subject,
      'listingTitle=transaction.listing.title'
    )}`
  );
});
console.log(
  `Wrote ${path.relative(process.cwd(), OUT)}: ${holds.STEP_NAMES.length} new steps, ${
    EMAILS.length
  } new email rules, ${Object.keys(TEMPLATES).length} new templates`
);
