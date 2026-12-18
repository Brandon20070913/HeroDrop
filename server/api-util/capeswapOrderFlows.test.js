/**
 * Purchase and refund flows: the money rules of every order process the site runs on Dev.
 *
 * - ext/launch-basics/default-purchase: card orders (alias default-purchase/release-1)
 * - ext/offers/default-purchase: offers (alias default-purchase/offers-2)
 * - ext/klarna/default-purchase: Klarna (alias default-purchase/klarna-1)
 *
 * These read the process files the repo keeps for those versions. They check the order of a
 * normal purchase, the refund paths, and rules that keep money safe: only the server sets a
 * price, only CapeSwap or a timer refunds, every refund gives the item back, nothing is refunded
 * after the seller is paid, and an unfinished checkout always ends by itself.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const PROCESSES = {
  'card orders (release-1)': 'ext/launch-basics/default-purchase/process.edn',
  'offers (offers-2)': 'ext/offers/default-purchase/process.edn',
  'Klarna (klarna-1)': 'ext/klarna/default-purchase/process.edn',
};

// Reads the steps of a process.edn into { name, actor, from, to, timer, privileged, actions }
const readSteps = file => {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const withoutComments = text
    .split('\n')
    .filter(line => !line.trim().startsWith(';;'))
    .join('\n');
  const start = withoutComments.indexOf(':transitions');
  const end = withoutComments.indexOf(':notifications');
  const transitions = withoutComments.slice(start, end);
  return transitions
    .split('{:name :transition/')
    .slice(1)
    .map(block => {
      const name = block.match(/^[a-z0-9-]+/)[0];
      const pick = re => (block.match(re) || [])[1] || null;
      return {
        name,
        actor: pick(/:actor :actor\.role\/([a-z]+)/),
        from: pick(/:from :state\/([a-z0-9-]+)/),
        to: pick(/:to :state\/([a-z0-9-]+)/),
        timer: /:at\s/.test(block),
        privileged: /:privileged\? true/.test(block),
        actions: (block.match(/:action\/[a-z-]+/g) || []).map(a => a.slice(8)),
      };
    });
};

const has = (step, action) => step.actions.includes(action);
const CHARGES = 'stripe-create-payment-intent';
const REFUNDS = 'stripe-refund-payment';
const PAYS_SELLER = 'stripe-create-payout';
const GIVES_ITEM_BACK = ['decline-stock-reservation', 'cancel-stock-reservation'];

Object.entries(PROCESSES).forEach(([label, file]) => {
  describe(`order process for ${label}`, () => {
    const steps = readSteps(file);
    const step = name => steps.find(s => s.name === name);

    it('is read in full', () => {
      expect(steps.length).toBeGreaterThan(20);
      steps.forEach(s => {
        expect({ name: s.name, to: s.to }).toEqual({ name: s.name, to: expect.any(String) });
      });
    });

    describe('a purchase', () => {
      it('starts with the buyer asking the server to set the price and hold the item', () => {
        const start = step('request-payment');
        expect(start).toMatchObject({ actor: 'customer', privileged: true, to: 'pending-payment' });
        expect(start.actions).toEqual(
          expect.arrayContaining([
            'create-pending-stock-reservation',
            'privileged-set-line-items',
            CHARGES,
          ])
        );
      });

      it('takes the money only when the buyer confirms, and keeps the item for them', () => {
        const confirm = step('confirm-payment');
        expect(confirm).toMatchObject({
          actor: 'customer',
          from: 'pending-payment',
          to: 'purchased',
        });
        expect(confirm.actions).toEqual([
          'accept-stock-reservation',
          'stripe-confirm-payment-intent',
          'stripe-capture-payment-intent',
        ]);
      });

      it('pays the seller only once the buyer has it, or after the waiting time', () => {
        const payouts = steps.filter(s => has(s, PAYS_SELLER));
        expect(payouts.length).toBeGreaterThan(0);
        payouts.forEach(s => {
          expect({ name: s.name, to: s.to }).toEqual({ name: s.name, to: 'received' });
          expect({ name: s.name, from: s.from }).toEqual({
            name: s.name,
            from: expect.stringMatching(/^(purchased|delivered|carrier-delivered|disputed)$/),
          });
          // The seller is never paid by their own click
          expect({ name: s.name, actor: s.actor }).not.toEqual({ name: s.name, actor: 'provider' });
        });
      });

      it('goes from paid to received along the normal path', () => {
        const path = ['request-payment', 'confirm-payment', 'mark-delivered', 'mark-received'];
        const states = path.map(name => step(name));
        expect(states.map(s => [s.from, s.to])).toEqual([
          [null, 'pending-payment'],
          ['pending-payment', 'purchased'],
          ['purchased', 'delivered'],
          ['delivered', 'received'],
        ]);
      });
    });

    describe('a refund', () => {
      const refunds = steps.filter(s => has(s, REFUNDS));

      it('exists for a paid order that is canceled or disputed', () => {
        ['cancel', 'auto-cancel', 'cancel-from-disputed', 'auto-cancel-from-disputed'].forEach(
          name => {
            const s = step(name);
            expect({ name, to: s.to }).toEqual({ name, to: 'canceled' });
            expect(has(s, REFUNDS)).toBe(true);
          }
        );
      });

      it('is always the full amount, and always gives the item back', () => {
        expect(refunds.length).toBeGreaterThan(4);
        refunds.forEach(s => {
          expect({ name: s.name, full: has(s, 'calculate-full-refund') }).toEqual({
            name: s.name,
            full: true,
          });
          expect({
            name: s.name,
            itemBack: GIVES_ITEM_BACK.some(a => has(s, a)),
          }).toEqual({ name: s.name, itemBack: true });
        });
      });

      it('is made only by CapeSwap or by a timer, never by the buyer or the seller alone', () => {
        refunds.forEach(s => {
          const who = s.timer ? 'timer' : s.actor;
          expect({ name: s.name, who }).toEqual({
            name: s.name,
            who: expect.stringMatching(/^(operator|timer)$/),
          });
        });
      });

      it('never happens after the seller was paid', () => {
        // Every state the order can reach once a payout was made
        const afterPayout = new Set(steps.filter(s => has(s, PAYS_SELLER)).map(s => s.to));
        let grew = true;
        while (grew) {
          grew = false;
          steps.forEach(s => {
            if (s.from && afterPayout.has(s.from) && !afterPayout.has(s.to)) {
              afterPayout.add(s.to);
              grew = true;
            }
          });
        }
        const lateRefunds = refunds.filter(s => afterPayout.has(s.from)).map(s => s.name);
        expect(lateRefunds).toEqual([]);
        // ...and no step both pays the seller and refunds the buyer
        expect(steps.filter(s => has(s, REFUNDS) && has(s, PAYS_SELLER))).toEqual([]);
      });
    });

    describe('money is set only by the server', () => {
      it('every step that sets a price or starts a charge is a server step', () => {
        steps
          .filter(s => has(s, 'privileged-set-line-items') || has(s, CHARGES))
          .forEach(s => {
            expect({ name: s.name, privileged: s.privileged }).toEqual({
              name: s.name,
              privileged: true,
            });
          });
      });
    });

    describe('an unfinished checkout', () => {
      it('always ends by itself, with the money given back and the item back on sale', () => {
        // Every state a charge was started in, and not taken at once, must have a timer out of
        // it that refunds. (An offer paid with the saved card is charged and taken in one step,
        // so the order is simply paid.)
        const waitingStates = [
          ...new Set(
            steps
              .filter(s => has(s, CHARGES) && !has(s, 'stripe-capture-payment-intent'))
              .map(s => s.to)
          ),
        ];
        expect(waitingStates).toContain('pending-payment');
        expect(waitingStates.length).toBeGreaterThan(0);
        waitingStates.forEach(state => {
          const timers = steps.filter(s => s.from === state && s.timer);
          expect({ state, timers: timers.length > 0 }).toEqual({ state, timers: true });
          timers.forEach(s => {
            expect({ name: s.name, refunds: has(s, REFUNDS) }).toEqual({
              name: s.name,
              refunds: true,
            });
            expect({
              name: s.name,
              itemBack: has(s, 'decline-stock-reservation'),
            }).toEqual({ name: s.name, itemBack: true });
          });
        });
      });
    });
  });
});
