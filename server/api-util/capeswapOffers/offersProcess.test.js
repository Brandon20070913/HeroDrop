/**
 * Offers (Build 6, switch OFFERS; Build 6B, switch OFFERS_AUTOPAY): the prepared order process
 * in ext/offers/default-purchase. It must be today's process with offer steps added, and
 * nothing else.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../..');
const FOLDER = path.join(ROOT, 'ext/offers/default-purchase');
const edn = fs.readFileSync(path.join(FOLDER, 'process.edn'), 'utf8');
// The process Dev runs today (version 3), as the repo keeps it
const today = fs.readFileSync(
  path.join(ROOT, 'ext/launch-basics/default-purchase/process.edn'),
  'utf8'
);

const STEPS_MARK = ';; ===== CapeSwap offers (Build 6, OFFERS): every step below is new =====';
const EMAILS_MARK = ';; ===== CapeSwap offers (Build 6, OFFERS): every email below is new =====';

const noComments = text =>
  text
    .split('\n')
    .filter(line => !line.trim().startsWith(';;'))
    .join('\n');
const squeezed = text => noComments(text).replace(/\s+/g, '');

const stepsStart = edn.indexOf(STEPS_MARK);
const stepsEnd = edn.indexOf('],\n :notifications');
const emailsStart = edn.indexOf(EMAILS_MARK);
const newSteps = edn.slice(stepsStart, stepsEnd);
const newEmails = edn.slice(emailsStart, edn.lastIndexOf(']}'));

const blocksOf = text =>
  text
    .split('\n  {:name ')
    .slice(1)
    .map(block => ({ name: block.split(',')[0].replace(/^:/, ''), text: block }));
const steps = blocksOf(newSteps);
const step = name => steps.find(s => s.name === `transition/${name}`);
const ROUNDS = [1, 2, 3];

describe('the prepared offers process (ext/offers/default-purchase)', () => {
  it('has the same steps, from and to the same states, as the website and the server expect', () => {
    const core = require('../../../src/util/capeswapOffersCore');
    const inProcess = steps.reduce((all, s) => {
      const from = (s.text.match(/:from :state\/([a-z0-9-]+)/) || [])[1] || null;
      const to = (s.text.match(/:to :state\/([a-z0-9-]+)/) || [])[1] || null;
      return { ...all, [s.name]: { from, to } };
    }, {});
    expect(inProcess).toEqual(core.STEPS);
    // And the steps only the server may run are the privileged ones
    const privileged = steps.filter(s => s.text.includes(':privileged? true')).map(s => s.name);
    expect(privileged.sort()).toEqual([...core.SERVER_ONLY_STEPS].sort());
  });

  it('is the process Dev runs today with the offer parts taken out', () => {
    expect(stepsStart).toBeGreaterThan(0);
    expect(emailsStart).toBeGreaterThan(stepsEnd);
    const withoutOffers = edn.slice(0, stepsStart) + edn.slice(stepsEnd, emailsStart) + ']}';
    expect(squeezed(withoutOffers)).toBe(squeezed(today));
  });

  it('adds 46 steps, every one named for offers', () => {
    expect(steps).toHaveLength(46);
    steps.forEach(s => expect(s.name).toMatch(/offer|counter/));
    expect(new Set(steps.map(s => s.name)).size).toBe(46);
  });

  it('Build 6B: charges the saved card in one step that only CapeSwap can run', () => {
    const auto = step('autopay-offer').text;
    expect(auto).toContain(':actor :actor.role/operator');
    expect(auto).toContain(':privileged? true');
    expect(auto).toContain(':from :state/offer-accepted');
    expect(auto).toContain(':to :state/purchased');
    // The address, the lines and the held unit first; the card last, so a refused card
    // changes nothing
    const order = [
      ':action/update-protected-data',
      ':action/privileged-set-line-items',
      ':action/accept-stock-reservation',
      ':action/stripe-create-payment-intent, :config {:use-customer-default-payment-method? true}',
      ':action/stripe-capture-payment-intent',
    ].map(action => auto.indexOf(action));
    order.forEach(at => expect(at).toBeGreaterThan(0));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Sharetribe confirms a saved-card payment itself
    expect(auto).not.toContain(':action/stripe-confirm-payment-intent');
    // No other step charges a saved card
    expect(edn.split(':use-customer-default-payment-method?')).toHaveLength(2);

    const emails = blocksOf(newEmails);
    const onAuto = emails.filter(e => e.text.includes(':on :transition/autopay-offer'));
    expect(onAuto.map(e => e.text.match(/:template :([a-z-]+)/)[1]).sort()).toEqual([
      'purchase-new-order',
      'purchase-offer-autopaid-to-customer',
      'purchase-order-receipt',
      'purchase-shipping-reminder',
    ]);
    // Where an automatic payment may follow, the "accepted" emails wait a minute (Sharetribe
    // drops a waiting email when the order moves on)
    const email = name => emails.find(e => e.name === `notification/${name}`).text;
    ROUNDS.forEach(n => {
      [
        `accept-offer-${n}-to-customer`,
        `make-offer-${n}-auto-accept-to-customer`,
        `make-offer-${n}-auto-accept-to-provider`,
      ].forEach(name => {
        expect(email(name)).toContain('[:time/first-entered-state :state/offer-accepted]');
        expect(email(name)).toContain('"PT1M"');
      });
      expect(email(`accept-counter-${n}-to-customer`)).not.toContain(':at');
    });
  });

  it('lets only the server run a step that sets a price, holds stock or starts a payment', () => {
    const serverOnly = [
      ':action/privileged-set-line-items',
      ':action/privileged-update-metadata',
      ':action/create-pending-stock-reservation',
      ':action/stripe-create-payment-intent',
    ];
    steps
      .filter(s => serverOnly.some(action => s.text.includes(action)))
      .forEach(s =>
        expect(`${s.name} ${s.text.includes(':privileged? true')}`).toBe(`${s.name} true`)
      );
    // Every step that names an amount builds the price lines
    ROUNDS.forEach(n => {
      [`make-offer-${n}`, `make-offer-${n}-auto-accept`, `make-offer-${n}-auto-decline`]
        .concat(`counter-offer-${n}`)
        .forEach(name => expect(step(name).text).toContain(':action/privileged-set-line-items'));
    });
    // And they are set again, on the server, right before the payment is made
    const pay = step('request-payment-for-offer').text;
    expect(pay.indexOf(':action/privileged-set-line-items')).toBeGreaterThan(0);
    expect(pay.indexOf(':action/stripe-create-payment-intent')).toBeGreaterThan(
      pay.indexOf(':action/privileged-set-line-items')
    );
  });

  it('gives each offer and each counter its own 24 hours', () => {
    ROUNDS.forEach(n => {
      ['offer', 'counter'].forEach(kind => {
        const expire = step(`expire-${kind}-${n}`).text;
        expect(expire).toContain(`[:time/first-entered-state :state/${kind}-${n}-pending]`);
        expect(expire).toContain('"PT24H"');
        expect(expire).toContain(':to :state/offer-expired');
        expect(expire).not.toContain(':actor');
      });
    });
  });

  it('stops after 3 rounds', () => {
    expect(newSteps).not.toContain('make-offer-4');
    expect(newSteps).not.toContain('counter-4');
    const fromThirdCounter = steps.filter(s => s.text.includes(':from :state/counter-3-pending'));
    expect(fromThirdCounter.map(s => s.name).sort()).toEqual([
      'transition/accept-counter-3',
      'transition/close-counter-3',
      'transition/decline-counter-3',
      'transition/expire-counter-3',
    ]);
  });

  it('holds one unit when an offer is accepted and gives it back on every way out', () => {
    const accepted = steps.filter(s => s.text.includes(':to :state/offer-accepted'));
    expect(accepted).toHaveLength(9);
    accepted.forEach(s => expect(s.text).toContain(':action/create-pending-stock-reservation'));
    // Only an accepted offer holds stock
    steps
      .filter(s => !s.text.includes(':to :state/offer-accepted'))
      .forEach(s => expect(s.text).not.toContain(':action/create-pending-stock-reservation'));

    ['confirm-offer-payment', 'autopay-offer'].forEach(name => {
      expect(step(name).text).toContain(':action/accept-stock-reservation');
      expect(step(name).text).toContain(':to :state/purchased');
    });
    [
      'expire-offer-hold',
      'expire-offer-payment',
      'cancel-offer-hold',
      'cancel-offer-payment',
    ].forEach(name => expect(step(name).text).toContain(':action/decline-stock-reservation'));
    // The hold is 24 hours from the acceptance, also while a payment is open
    ['expire-offer-hold', 'expire-offer-payment'].forEach(name => {
      expect(step(name).text).toContain('[:time/first-entered-state :state/offer-accepted]');
      expect(step(name).text).toContain('"PT24H"');
      expect(step(name).text).toContain(':to :state/offer-hold-expired');
    });
    // An open payment is refunded when the hold ends, like an unfinished normal checkout
    ['expire-offer-payment', 'cancel-offer-payment'].forEach(name =>
      expect(step(name).text).toContain(':action/stripe-refund-payment')
    );
  });

  it('pays a seller nowhere new: payouts stay where they are today', () => {
    expect(newSteps).not.toContain(':action/stripe-create-payout');
    const payouts = text => text.split(':action/stripe-create-payout').length - 1;
    expect(payouts(edn)).toBe(payouts(today));
    // The payment itself uses the same Sharetribe actions as a normal order
    const actionsOf = text => [...text.matchAll(/\{:name (:action\/[a-z-]+)\}/g)].map(m => m[1]);
    const confirmToday = today
      .slice(today.indexOf('{:name :transition/confirm-payment,'))
      .split('\n  {:name')[0];
    expect(actionsOf(step('confirm-offer-payment').text)).toEqual(actionsOf(confirmToday));
  });

  it('reminds 2 hours before an offer, a counter or a hold ends', () => {
    const reminders = blocksOf(newEmails).filter(e => e.name.includes('reminder'));
    const offerReminders = reminders.filter(
      e => !e.name.includes('hold') && !e.name.includes('shipping')
    );
    expect(offerReminders).toHaveLength(6);
    offerReminders.forEach(e => expect(e.text).toContain('"PT22H"'));
    const holdReminders = reminders.filter(e => e.name.includes('hold'));
    expect(holdReminders).toHaveLength(10);
    holdReminders.forEach(e => {
      expect(e.text).toContain('[:time/first-entered-state :state/offer-accepted]');
      expect(e.text).toContain('"PT22H"');
      expect(e.text).toContain(':to :actor.role/customer');
    });
  });

  it('sends a paid offer the same three emails as a normal paid order', () => {
    const onPaid = blocksOf(newEmails).filter(e =>
      e.text.includes(':on :transition/confirm-offer-payment')
    );
    expect(onPaid.map(e => e.text.match(/:template :([a-z-]+)/)[1]).sort()).toEqual([
      'purchase-new-order',
      'purchase-order-receipt',
      'purchase-shipping-reminder',
    ]);
  });

  it('has an email file for every email rule', () => {
    const templates = [...new Set([...edn.matchAll(/:template :([a-z-]+)\}/g)].map(m => m[1]))];
    templates.forEach(name => {
      expect(fs.existsSync(path.join(FOLDER, 'templates', name, `${name}-html.html`))).toBe(true);
      expect(fs.existsSync(path.join(FOLDER, 'templates', name, `${name}-subject.txt`))).toBe(true);
    });
    expect(templates.filter(name => name.startsWith('purchase-offer-'))).toHaveLength(17);
  });

  it('keeps the offer emails to amounts: no names, no contact details, no banned words', () => {
    const banned = ['authentic', 'verified', 'official', 'licensed', 'guaranteed real'];
    const folders = fs
      .readdirSync(path.join(FOLDER, 'templates'))
      .filter(name => name.startsWith('purchase-offer-'));
    expect(folders).toHaveLength(17);
    folders.forEach(name => {
      ['html.html', 'subject.txt'].forEach(end => {
        const text = fs.readFileSync(
          path.join(FOLDER, 'templates', name, `${name}-${end}`),
          'utf8'
        );
        const low = text.toLowerCase();
        banned.forEach(word => expect(`${name}: ${low.includes(word)}`).toBe(`${name}: false`));
        [
          'display-name',
          'protected-data',
          '=customer.',
          '=provider.',
          '{{customer',
          '{{provider',
          'phone',
        ].forEach(part =>
          expect(`${name} ${part}: ${low.includes(part)}`).toBe(`${name} ${part}: false`)
        );
        expect(text).toContain('CapeSwapEmails.Offers.');
      });
    });
  });
});
