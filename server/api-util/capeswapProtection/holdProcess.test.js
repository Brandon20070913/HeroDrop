/**
 * Protection suite: the prepared process version (ext/protection-suite), on no environment yet.
 * It matches the step list, holds what it says it holds, and is what its script writes. And the
 * timers the pages tell people about are the timers of the process orders run on today.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const holds = require('../../../src/util/capeswapHoldStepsCore');
const orderCore = require('../../../src/util/capeswapOrderProtectionCore');
const claimsCore = require('../../../src/util/capeswapClaimsCore');

const EXT = path.join(__dirname, '../../../ext');
const DIR = path.join(EXT, 'protection-suite/default-purchase');
const TODAY = path.join(EXT, 'sealed-protection/default-purchase');
const ednOf = dir => fs.readFileSync(path.join(dir, 'process.edn'), 'utf8');

// { step: { by, days, from, to, money } }
const stepsOf = edn =>
  edn
    .slice(0, edn.indexOf(':notifications'))
    .split('{:name :transition/')
    .slice(1)
    .reduce((all, chunk) => {
      const one = pattern => (chunk.match(pattern) || [])[1] || null;
      return {
        ...all,
        [`transition/${one(/^([a-z0-9-]+),/)}`]: {
          by: one(/:actor :actor\.role\/(\w+)/) || 'timer',
          days: Number(one(/:fn\/period \["P(\d+)D"\]/)) || null,
          since: one(/:time\/first-entered-state :state\/([\w-]+)/),
          from: one(/:from :state\/([\w-]+)/),
          to: one(/:to :state\/([\w-]+)/),
          money: /stripe-refund-payment/.test(chunk)
            ? 'refund'
            : /stripe-create-payout/.test(chunk)
            ? 'payout'
            : null,
        },
      };
    }, {});

describe('the prepared process version', () => {
  const steps = stepsOf(ednOf(DIR));
  const before = stepsOf(ednOf(TODAY));

  it('has every hold step as the step list says, and changes no other step', () => {
    holds.STEP_NAMES.forEach(name => {
      const { by, from, to, money = null, after = null } = holds.STEPS[name];
      expect([name, steps[name]]).toEqual([
        name,
        { by, from, to, money, days: after, since: after ? from : null },
      ]);
    });
    const { ...others } = steps;
    holds.STEP_NAMES.forEach(name => delete others[name]);
    expect(others).toEqual(before);
  });

  it('can stop an order for a bank dispute from every state a paid order waits in', () => {
    const paid = [
      ...Object.values(orderCore.ORDER_STATES),
      ...claimsCore.OPEN_CLAIM_STATES,
      holds.STATES.PAYOUT_HOLD,
    ];
    expect([...holds.FREEZE_FROM].sort()).toEqual([...paid].sort());
    paid.forEach(state => {
      const freeze = holds.bankDisputeStep(state);
      expect(steps[freeze]).toMatchObject({ from: state, to: 'bank-dispute', money: null });
    });
  });

  it('moves no money by itself while the bank decides, or after it decided for the buyer', () => {
    const out = state => Object.values(steps).filter(s => s.from === state);
    expect(out(holds.STATES.BANK_DISPUTE).filter(s => s.by === 'timer')).toEqual([]);
    expect(out(holds.STATES.BANK_REFUNDED)).toEqual([]);
    const lost = Object.values(steps).filter(s => s.to === holds.STATES.BANK_REFUNDED);
    expect(lost.map(s => s.money)).toEqual([null]);
  });

  it('has a template for every email', () => {
    const used = [...ednOf(DIR).matchAll(/:template :([a-z0-9-]+)/g)].map(m => m[1]);
    [...new Set(used)].forEach(name => {
      const file = kind =>
        fs.readFileSync(path.join(DIR, 'templates', name, `${name}-${kind}`), 'utf8');
      expect(file('subject.txt').length).toBeGreaterThan(20);
      expect(file('html.html')).toContain('{{#with transaction}}');
    });
  });

  it('is exactly what its script writes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capeswap-holds-'));
    try {
      const script = path.join(EXT, 'protection-suite/tools/make-holds-process.js');
      execFileSync(process.execPath, [script, dir]);
      const filesOf = root =>
        fs
          .readdirSync(root, { recursive: true })
          .filter(f => fs.statSync(path.join(root, f)).isFile())
          .sort()
          .map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
      expect(filesOf(dir)).toEqual(filesOf(DIR));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the timers the pages tell people about', () => {
  it("are the ones in today's process", () => {
    const steps = Object.values(stepsOf(ednOf(TODAY)));
    Object.entries(orderCore.TIMERS).forEach(([state, { days, does }]) => {
      const timers = steps.filter(s => s.by === 'timer' && s.from === state);
      expect(timers).toHaveLength(1);
      const [timer] = timers;
      expect([state, timer.days, timer.money || 'review']).toEqual([state, days, does]);
      expect([state, timer.since || state]).toEqual([state, state]);
    });
  });
});
