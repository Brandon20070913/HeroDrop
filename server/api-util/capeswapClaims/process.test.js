/**
 * CapeSwap sealed item protection: the claims process (ext/sealed-protection/default-purchase)
 * matches the step list the site and server use (src/util/capeswapClaimsCore.js).
 */
const fs = require('fs');
const path = require('path');
const claimsCore = require('../../../src/util/capeswapClaimsCore');

const DIR = path.join(__dirname, '../../../ext/sealed-protection/default-purchase');
const edn = fs.readFileSync(path.join(DIR, 'process.edn'), 'utf8');

// { name: { actor, privileged, from, to, actions } } from the process file's transitions
const transitions = (() => {
  const found = {};
  // The transitions come before the notifications; each one starts with {:name :transition/
  const part = edn.slice(0, edn.indexOf(':notifications'));
  part
    .split('{:name :transition/')
    .slice(1)
    .forEach(chunk => {
      const name = chunk.match(/^([a-z0-9-]+),/)[1];
      const field = key => (chunk.match(new RegExp(`:${key} :([a-z./-]+)`)) || [])[1] || null;
      found[`transition/${name}`] = {
        actor: field('actor'),
        privileged: /:privileged\? true/.test(chunk),
        from: field('from'),
        to: field('to'),
        actions: chunk,
      };
    });
  return found;
})();

const actorOf = by =>
  ({ customer: 'actor.role/customer', provider: 'actor.role/provider', operator: 'actor.role/operator' }[
    by
  ] || null);

describe('the claims process file', () => {
  it('has every new step, from and to the right states', () => {
    claimsCore.STEP_NAMES.forEach(name => {
      const t = transitions[name];
      expect([name, !!t]).toEqual([name, true]);
      expect([name, t.from]).toEqual([name, `state/${claimsCore.STEPS[name].from}`]);
      expect([name, t.to]).toEqual([name, `state/${claimsCore.STEPS[name].to}`]);
    });
  });

  it('makes every step a member takes server-only (privileged)', () => {
    claimsCore.SERVER_RUN_STEPS.forEach(name => {
      expect([name, transitions[name]?.privileged]).toEqual([name, true]);
    });
    ['transition/mark-delivered', 'transition/dispute', 'transition/dispute-after-carrier-delivered'].forEach(
      name => expect([name, transitions[name]?.privileged]).toEqual([name, true])
    );
  });

  it('has the right actor on every new step', () => {
    claimsCore.STEP_NAMES.forEach(name => {
      const by = claimsCore.STEPS[name].by;
      if (by === 'timer') {
        expect([name, transitions[name].actor]).toEqual([name, null]);
      } else {
        expect([name, transitions[name].actor]).toEqual([name, actorOf(by)]);
      }
    });
  });

  it('refunds only on refund steps and pays out only on payout steps', () => {
    Object.entries(transitions).forEach(([name, t]) => {
      if (!claimsCore.STEP_NAMES.includes(name)) {
        return;
      }
      const refunds = /stripe-refund-payment/.test(t.actions);
      const pays = /stripe-create-payout/.test(t.actions);
      expect([name, refunds]).toEqual([name, claimsCore.REFUND_STEPS.includes(name)]);
      expect([name, pays]).toEqual([name, claimsCore.PAYOUT_STEPS.includes(name)]);
    });
  });

  it('has a template folder for every notification', () => {
    const templates = new Set(fs.readdirSync(path.join(DIR, 'templates')));
    const used = [...edn.matchAll(/:template :([a-z0-9-]+)/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(20);
    used.forEach(name => expect([name, templates.has(name)]).toEqual([name, true]));
  });

  it('keeps the old claim timer (60 days) and the 10% commission untouched', () => {
    expect(edn).toMatch(/P60D/);
    expect(edn).not.toMatch(/:percentage 1[1-9]/);
  });
});
