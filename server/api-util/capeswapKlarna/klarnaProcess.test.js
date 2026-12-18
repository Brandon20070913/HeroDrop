/**
 * Klarna at checkout (switch CHECKOUT_KLARNA): the prepared order process in
 * ext/klarna/default-purchase. It must be the offers process (what Dev runs today) with the
 * Klarna steps added, and nothing else.
 */
const fs = require('fs');
const path = require('path');

const core = require('../../../src/util/capeswapKlarnaCore');

const ROOT = path.join(__dirname, '../../..');
const FOLDER = path.join(ROOT, 'ext/klarna/default-purchase');
const edn = fs.readFileSync(path.join(FOLDER, 'process.edn'), 'utf8');
// The process Dev runs today (version 5, alias offers-2), as the repo keeps it
const TODAY_FOLDER = path.join(ROOT, 'ext/offers/default-purchase');
const today = fs.readFileSync(path.join(TODAY_FOLDER, 'process.edn'), 'utf8');

const STEPS_MARK =
  ';; ===== CapeSwap Klarna (switch CHECKOUT_KLARNA): every step below is new =====';
const EMAILS_MARK =
  ';; ===== CapeSwap Klarna (switch CHECKOUT_KLARNA): every email below is new =====';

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
const emails = blocksOf(newEmails);
const step = name => steps.find(s => s.name === `transition/${name}`);
const actionsOf = block => (block.text.match(/:action\/[a-z-]+/g) || []).map(a => a.slice(8));

describe('the prepared Klarna process (ext/klarna/default-purchase)', () => {
  it('has the same steps, from and to the same states, as the website and the server expect', () => {
    const inProcess = steps.reduce((all, s) => {
      const from = (s.text.match(/:from :state\/([a-z0-9-]+)/) || [])[1] || null;
      const to = (s.text.match(/:to :state\/([a-z0-9-]+)/) || [])[1] || null;
      return { ...all, [s.name]: { from, to } };
    }, {});
    expect(inProcess).toEqual(core.STEPS);
  });

  it('is the process Dev runs today with the Klarna parts taken out', () => {
    expect(stepsStart).toBeGreaterThan(0);
    expect(emailsStart).toBeGreaterThan(stepsEnd);
    const withoutKlarna = edn.slice(0, stepsStart) + edn.slice(stepsEnd, emailsStart) + ']}';
    expect(squeezed(withoutKlarna)).toBe(squeezed(today));
  });

  it('adds 5 steps, every one named for Klarna', () => {
    expect(steps).toHaveLength(5);
    steps.forEach(s => expect(s.name).toMatch(/klarna/));
    expect(new Set(steps.map(s => s.name)).size).toBe(5);
  });

  it('starts a Klarna order the way a card order starts, with the push payment in place of the card payment', () => {
    const card = blocksOf(edn.slice(0, stepsStart)).find(
      s => s.name === 'transition/request-payment'
    );
    const klarna = step('request-klarna-payment');
    expect(actionsOf(klarna)).toEqual(
      actionsOf(card).map(action =>
        action === 'stripe-create-payment-intent' ? 'stripe-create-payment-intent-push' : action
      )
    );
    expect(actionsOf(klarna)).toContain('privileged-set-line-items');
    // Only CapeSwap's server can start one: it sets the price lines
    expect(klarna.text).toContain(':actor :actor.role/customer');
    expect(klarna.text).toContain(':privileged? true');
    expect(klarna.text).not.toContain(':from ');
  });

  it('finishes a Klarna order the way a card order is finished', () => {
    const card = blocksOf(edn.slice(0, stepsStart)).find(
      s => s.name === 'transition/confirm-payment'
    );
    expect(actionsOf(step('confirm-klarna-payment'))).toEqual(actionsOf(card));
    expect(actionsOf(step('operator-confirm-klarna-payment'))).toEqual(actionsOf(card));
    expect(step('confirm-klarna-payment').text).toContain(':actor :actor.role/customer');
    expect(step('operator-confirm-klarna-payment').text).toContain(':actor :actor.role/operator');
    // Both confirm with Stripe before anything else counts as paid
    expect(actionsOf(card)).toContain('stripe-confirm-payment-intent');
  });

  it('ends an unpaid Klarna order the way an unpaid card order ends, after 30 minutes', () => {
    const card = blocksOf(edn.slice(0, stepsStart)).find(
      s => s.name === 'transition/expire-payment'
    );
    const expire = step('expire-klarna-payment');
    expect(actionsOf(expire)).toEqual(actionsOf(card));
    expect(expire.text).toContain(':time/first-entered-state :state/klarna-pending-payment');
    expect(expire.text).toContain(`{:fn/period ["PT${core.waitMinutes()}M"]}`);
    expect(expire.text).not.toContain(':actor');
    // "Pay another way" does the same at once, and only CapeSwap's server can run it
    const cancel = step('cancel-klarna-payment');
    expect(actionsOf(cancel)).toEqual(actionsOf(card));
    expect(cancel.text).toContain(':actor :actor.role/operator');
    // The held unit always goes back, and a payment that came in late is returned
    expect(actionsOf(card)).toEqual(
      expect.arrayContaining(['stripe-refund-payment', 'decline-stock-reservation'])
    );
  });

  it('only CapeSwap runs the two operator steps', () => {
    const operator = steps
      .filter(s => s.text.includes(':actor :actor.role/operator'))
      .map(s => s.name);
    expect(operator.sort()).toEqual([...core.OPERATOR_KLARNA_STEPS].sort());
  });

  it('uses only Sharetribe’s own actions for the payment', () => {
    const used = new Set(steps.flatMap(actionsOf).filter(a => a.startsWith('stripe-')));
    expect([...used].sort()).toEqual([
      'stripe-capture-payment-intent',
      'stripe-confirm-payment-intent',
      'stripe-create-payment-intent-push',
      'stripe-refund-payment',
    ]);
  });

  it('sends a paid Klarna order the same three emails as a paid card order, whoever finished it', () => {
    // (the first email rule sits on the list's opening line)
    const cardRules = blocksOf(
      edn.slice(stepsEnd, emailsStart).replace(' [{:name ', '\n  {:name ')
    ).filter(e => e.text.includes(':on :transition/confirm-payment,'));
    const cardTemplates = cardRules.map(e => (e.text.match(/:template :([a-z-]+)/) || [])[1]);
    expect(cardTemplates).toHaveLength(3);
    expect(emails).toHaveLength(6);
    core.PAID_KLARNA_STEPS.forEach(paidStep => {
      const rules = emails.filter(e => e.text.includes(`:on :${paidStep},`));
      expect(rules.map(e => (e.text.match(/:template :([a-z-]+)/) || [])[1]).sort()).toEqual(
        [...cardTemplates].sort()
      );
    });
    // No email names a template that is not in the folder
    emails.forEach(e => {
      const template = (e.text.match(/:template :([a-z-]+)/) || [])[1];
      expect(fs.existsSync(path.join(FOLDER, 'templates', template))).toBe(true);
    });
  });

  it('adds no email template of its own', () => {
    const list = folder => fs.readdirSync(path.join(folder, 'templates')).sort();
    expect(list(FOLDER)).toEqual(list(TODAY_FOLDER));
  });

  it('has one new state, and every state it names exists', () => {
    const states = text => new Set(text.match(/:state\/[a-z0-9-]+/g) || []);
    const before = states(noComments(today));
    const added = [...states(noComments(edn))].filter(s => !before.has(s));
    expect(added).toEqual([`:state/${core.STATES.WAITING}`]);
  });
});
