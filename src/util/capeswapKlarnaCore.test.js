import * as core from './capeswapKlarnaCore';
import settings from '../config/configCapeSwapBuying';
import { PAID_STEPS } from './capeswapOffersCore';

// Klarna at checkout (CHECKOUT_KLARNA): the rules the website and the server share.

const FITS = {
  on: true,
  currency: 'USD',
  totalInCents: 6500,
  country: 'US',
  deliveryMethod: 'shipping',
};
const fits = more => core.klarnaFits({ ...FITS, ...more });

describe('the Klarna settings', () => {
  it('has its own switch, off unless it is set', () => {
    expect(settings.flags.find(f => f.id === 'checkoutKlarna')).toEqual({
      id: 'checkoutKlarna',
      setting: 'CHECKOUT_KLARNA',
    });
  });

  it('is for US dollar orders to the US, from $50 to $10,000, held 30 minutes', () => {
    expect(core.currencyOf()).toBe('USD');
    expect(core.countryOf()).toBe('US');
    expect(core.lowestInCents()).toBe(5000);
    expect(core.highestInCents()).toBe(1000000);
    expect(core.waitMinutes()).toBe(30);
    expect(settings.klarna.processAlias).toBe('default-purchase/klarna-1');
  });
});

describe('may this order be paid with Klarna', () => {
  it('yes: switch on, US dollars, shipped to the US, total in range', () => {
    expect(fits()).toEqual({ ok: true, reason: null });
    expect(fits({ country: 'us', currency: 'usd' }).ok).toBe(true);
    expect(fits({ totalInCents: 5000 }).ok).toBe(true);
    expect(fits({ totalInCents: 1000000 }).ok).toBe(true);
  });

  it('no while the switch is off, whatever else is true', () => {
    expect(fits({ on: false })).toEqual({ ok: false, reason: 'off' });
    expect(fits({ on: undefined }).reason).toBe('off');
    // Only the real answer "on" counts, not something that merely looks true
    expect(fits({ on: 'true' }).reason).toBe('off');
    expect(core.klarnaFits().reason).toBe('off');
  });

  it('no below the lowest or above the highest total', () => {
    expect(fits({ totalInCents: 4999 }).reason).toBe('low');
    expect(fits({ totalInCents: 1000001 }).reason).toBe('high');
    expect(fits({ totalInCents: undefined }).reason).toBe('low');
    expect(fits({ totalInCents: 65.5 }).reason).toBe('low');
  });

  it('no in another currency', () => {
    expect(fits({ currency: 'EUR' }).reason).toBe('currency');
    expect(fits({ currency: undefined }).reason).toBe('currency');
  });

  it('no for an address outside the US', () => {
    expect(fits({ country: 'CA' }).reason).toBe('country');
    expect(fits({ country: 'GB' }).reason).toBe('country');
  });

  it('lets the checkout offer it before the address is typed, and the server refuse it', () => {
    expect(fits({ country: undefined }).ok).toBe(true);
    expect(fits({ country: '' }).ok).toBe(true);
    expect(fits({ country: undefined, strictCountry: true }).reason).toBe('country');
    expect(fits({ country: '  ', strictCountry: true }).reason).toBe('country');
  });

  it('no for local pickup, an accepted offer, or Family Mode', () => {
    expect(fits({ deliveryMethod: 'pickup' }).reason).toBe('pickup');
    expect(fits({ isOffer: true }).reason).toBe('offer');
    expect(fits({ familyMode: true }).reason).toBe('family');
  });
});

describe('the Klarna steps', () => {
  it('are five, around one waiting state', () => {
    expect(core.STEP_NAMES).toEqual([
      'transition/request-klarna-payment',
      'transition/confirm-klarna-payment',
      'transition/operator-confirm-klarna-payment',
      'transition/expire-klarna-payment',
      'transition/cancel-klarna-payment',
    ]);
    expect(core.STATES.WAITING).toBe('klarna-pending-payment');
    core.STEP_NAMES.filter(name => name !== core.REQUEST_KLARNA_PAYMENT).forEach(name => {
      expect(core.STEPS[name].from).toBe(core.STATES.WAITING);
    });
    expect(core.STEPS[core.REQUEST_KLARNA_PAYMENT]).toEqual({
      from: null,
      to: core.STATES.WAITING,
    });
  });

  it('tells where an order stands from its last step', () => {
    expect(core.standingOf(core.REQUEST_KLARNA_PAYMENT)).toBe('waiting');
    expect(core.standingOf(core.CONFIRM_KLARNA_PAYMENT)).toBe('paid');
    expect(core.standingOf(core.OPERATOR_CONFIRM_KLARNA_PAYMENT)).toBe('paid');
    expect(core.standingOf(core.EXPIRE_KLARNA_PAYMENT)).toBe('undone');
    expect(core.standingOf(core.CANCEL_KLARNA_PAYMENT)).toBe('undone');
    // A card order, or a Klarna order that moved on to shipping
    expect(core.standingOf('transition/request-payment')).toBe(null);
    expect(core.standingOf('transition/mark-delivered')).toBe(null);
    expect(core.standingOf(undefined)).toBe(null);
  });

  it('knows a Klarna step from any other', () => {
    core.STEP_NAMES.forEach(name => expect(core.isKlarnaStep(name)).toBe(true));
    expect(core.isKlarnaStep('transition/confirm-payment')).toBe(false);
    expect(core.isKlarnaStep(undefined)).toBe(false);
    expect(core.isKlarnaStep('toString')).toBe(false);
    expect(core.isWaitingKlarnaStep(core.REQUEST_KLARNA_PAYMENT)).toBe(true);
    expect(core.isWaitingKlarnaStep(core.CONFIRM_KLARNA_PAYMENT)).toBe(false);
    expect(core.isPaidKlarnaStep(core.OPERATOR_CONFIRM_KLARNA_PAYMENT)).toBe(true);
    expect(core.isPaidKlarnaStep(core.REQUEST_KLARNA_PAYMENT)).toBe(false);
  });

  it('counts an order as paid with Klarna from its steps, also after it shipped', () => {
    const steps = names => names.map(transition => ({ transition }));
    expect(
      core.wasPaidWithKlarna(
        steps([
          core.REQUEST_KLARNA_PAYMENT,
          core.CONFIRM_KLARNA_PAYMENT,
          'transition/mark-delivered',
        ])
      )
    ).toBe(true);
    expect(
      core.wasPaidWithKlarna(
        steps([core.REQUEST_KLARNA_PAYMENT, core.OPERATOR_CONFIRM_KLARNA_PAYMENT])
      )
    ).toBe(true);
    expect(
      core.wasPaidWithKlarna(steps([core.REQUEST_KLARNA_PAYMENT, core.EXPIRE_KLARNA_PAYMENT]))
    ).toBe(false);
    expect(
      core.wasPaidWithKlarna(steps(['transition/request-payment', 'transition/confirm-payment']))
    ).toBe(false);
    expect(core.wasPaidWithKlarna(undefined)).toBe(false);
  });

  it('is a paid order to everything that looks for paid orders', () => {
    // Shared by the unshipped alert, delivery watch, pickup, order tracking and more
    core.PAID_KLARNA_STEPS.forEach(name => expect(PAID_STEPS).toContain(name));
    core.UNDONE_KLARNA_STEPS.forEach(name => expect(PAID_STEPS).not.toContain(name));
    expect(PAID_STEPS).not.toContain(core.REQUEST_KLARNA_PAYMENT);
  });
});
