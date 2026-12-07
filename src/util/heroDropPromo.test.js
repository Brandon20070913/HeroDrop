import promoSettings from '../config/heroDropPromo';
import {
  PROMO_BAR_CLOSED_CLASS,
  PROMO_BAR_STORAGE_KEY,
  closePromoBar,
  dayInTimeZone,
  forgetPromoCode,
  formatPromoEndDate,
  getPromo,
  getPromoState,
  hidePromoBar,
  isGrandOpeningPromoOn,
  isPromoBarClosed,
  promoErrorReason,
  promoPriceInCents,
  readRememberedPromoCode,
  rememberPromoCode,
} from './heroDropPromo';
import {
  discountInCents,
  matchesPromoCode,
  normalizeCode,
  promoKey,
  promoState,
} from './heroDropPromoCore';

// This file also checks the owner's real settings file, so it reads the real one
// (other tests get a switched-off copy, see src/setupTests.js).
jest.unmock('../config/heroDropPromo');

const pacific = 'America/Los_Angeles';
// The offer as the owner described it: 10% off the item, at most $40 (it was $25 until
// 2026-12-06), ends with July 31, 2027.
const offer = {
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 4000,
  endDate: '2027-07-31',
  timeZone: pacific,
};

describe('heroDropPromo', () => {
  describe('dayInTimeZone()', () => {
    it('gives the day in the given time zone, not the UTC day', () => {
      // 06:30 UTC on Aug 1 is still 23:30 on Jul 31 in US Pacific time
      const date = new Date('2027-08-01T06:30:00Z');
      expect(dayInTimeZone(date, pacific)).toEqual('2027-07-31');
      expect(dayInTimeZone(date, 'UTC')).toEqual('2027-08-01');
    });

    it('uses UTC when the time zone is missing or unknown', () => {
      const date = new Date('2027-08-01T06:30:00Z');
      expect(dayInTimeZone(date)).toEqual('2027-08-01');
      expect(dayInTimeZone(date, '')).toEqual('2027-08-01');
      expect(dayInTimeZone(date, 'Not/AZone')).toEqual('2027-08-01');
    });
  });

  describe('isGrandOpeningPromoOn() and promoState()', () => {
    const before = new Date('2027-07-01T12:00:00Z');

    it('is off when the switch is off, whatever the date says', () => {
      expect(isGrandOpeningPromoOn({ ...offer, on: false }, before)).toBe(false);
      expect(promoState({ ...offer, on: false }, before)).toEqual('off');
      expect(isGrandOpeningPromoOn({}, before)).toBe(false);
      expect(isGrandOpeningPromoOn(null, before)).toBe(false);
    });

    it('reads the real settings file when no settings are passed in', () => {
      // The owner turns the switch on and off, so this only checks that an answer comes back.
      expect(typeof isGrandOpeningPromoOn()).toBe('boolean');
    });

    it('is off with no end date: an offer without a last day never runs', () => {
      expect(isGrandOpeningPromoOn({ ...offer, endDate: '' }, before)).toBe(false);
      expect(promoState({ ...offer, endDate: '' }, before)).toEqual('off');
    });

    it('is on before the end date and all through the last day', () => {
      expect(isGrandOpeningPromoOn(offer, before)).toBe(true);
      // 23:59 on July 31, Pacific time (summer time: 7 hours behind UTC)
      expect(isGrandOpeningPromoOn(offer, new Date('2027-08-01T06:59:00Z'))).toBe(true);
      expect(promoState(offer, new Date('2027-08-01T06:59:00Z'))).toEqual('on');
    });

    it('has ended as soon as the last day is over', () => {
      // 00:00 on August 1, Pacific time
      expect(isGrandOpeningPromoOn(offer, new Date('2027-08-01T07:00:00Z'))).toBe(false);
      expect(promoState(offer, new Date('2027-08-01T07:00:00Z'))).toEqual('ended');
      expect(promoState(offer, new Date('2028-01-01T12:00:00Z'))).toEqual('ended');
    });

    it('stays off when a setting cannot be read', () => {
      expect(promoState({ ...offer, endDate: '7/31/2027' }, before)).toEqual('off');
      expect(promoState({ ...offer, endDate: 'soon' }, before)).toEqual('off');
      expect(promoState({ ...offer, code: '  ' }, before)).toEqual('off');
      expect(promoState({ ...offer, percentOff: '10' }, before)).toEqual('off');
      expect(promoState({ ...offer, percentOff: 0 }, before)).toEqual('off');
      expect(promoState({ ...offer, percentOff: 150 }, before)).toEqual('off');
      expect(promoState({ ...offer, maxDiscountInCents: 0 }, before)).toEqual('off');
      expect(promoState({ ...offer, maxDiscountInCents: 25.5 }, before)).toEqual('off');
    });
  });

  describe('the code', () => {
    it('is accepted in any capitalization and with spaces around it', () => {
      expect(matchesPromoCode(offer, 'GRANDOPENING')).toBe(true);
      expect(matchesPromoCode(offer, 'grandopening')).toBe(true);
      expect(matchesPromoCode(offer, ' GrandOpening  ')).toBe(true);
    });

    it('is refused when it is another word, empty, or not text', () => {
      expect(matchesPromoCode(offer, 'GRANDOPENIN')).toBe(false);
      expect(matchesPromoCode(offer, 'GRAND OPENING')).toBe(false);
      expect(matchesPromoCode(offer, '')).toBe(false);
      expect(matchesPromoCode(offer, '   ')).toBe(false);
      expect(matchesPromoCode(offer, null)).toBe(false);
      expect(matchesPromoCode(offer, 12345)).toBe(false);
      expect(matchesPromoCode(null, 'GRANDOPENING')).toBe(false);
      expect(matchesPromoCode({ ...offer, code: '' }, '')).toBe(false);
    });

    it('is tidied up to capital letters', () => {
      expect(normalizeCode(' grandOpening ')).toEqual('GRANDOPENING');
      expect(normalizeCode(undefined)).toEqual('');
    });
  });

  describe('discountInCents(): the discount math', () => {
    it('takes 10% off the item price', () => {
      // $150.00 -> $15.00
      expect(discountInCents(offer, 15000)).toEqual(1500);
      // $5.00 -> $0.50
      expect(discountInCents(offer, 500)).toEqual(50);
      // $42.50 -> $4.25
      expect(discountInCents(offer, 4250)).toEqual(425);
    });

    it('never takes more than $40 off', () => {
      // $400.00 is the last price where 10% fits under the cap
      expect(discountInCents(offer, 40000)).toEqual(4000);
      // $400.01 and up: capped
      expect(discountInCents(offer, 40001)).toEqual(4000);
      // $500.00: 10% would be $50.00
      expect(discountInCents(offer, 50000)).toEqual(4000);
      // $5,000.00: $4,960.00 with the code
      expect(discountInCents(offer, 500000)).toEqual(4000);
      // $12,000.00
      expect(discountInCents(offer, 1200000)).toEqual(4000);
    });

    it('rounds to the nearest cent, half a cent up', () => {
      // $9.99 -> 99.9 cents -> $1.00
      expect(discountInCents(offer, 999)).toEqual(100);
      // $9.94 -> 99.4 cents -> $0.99
      expect(discountInCents(offer, 994)).toEqual(99);
      // $10.05 -> 100.5 cents -> $1.01
      expect(discountInCents(offer, 1005)).toEqual(101);
      // $0.04 -> 0.4 cents -> nothing
      expect(discountInCents(offer, 4)).toEqual(0);
    });

    it('gives whole cents for every price from $0.01 to $500.00, never above the cap', () => {
      for (let price = 1; price <= 50000; price++) {
        const discount = discountInCents(offer, price);
        expect(Number.isInteger(discount)).toBe(true);
        expect(discount).toBeGreaterThanOrEqual(0);
        expect(discount).toBeLessThanOrEqual(4000);
        // Never further than half a cent from the exact 10%, unless the cap applies
        if (discount < 4000) {
          expect(Math.abs(discount - price / 10)).toBeLessThanOrEqual(0.5);
        }
      }
    });

    it('gives nothing for a price that is missing, zero, negative or not whole cents', () => {
      expect(discountInCents(offer, 0)).toEqual(0);
      expect(discountInCents(offer, -500)).toEqual(0);
      expect(discountInCents(offer, 150.5)).toEqual(0);
      expect(discountInCents(offer, '15000')).toEqual(0);
      expect(discountInCents(offer, undefined)).toEqual(0);
      expect(discountInCents(offer, NaN)).toEqual(0);
    });

    it('gives nothing when the percent or the cap cannot be read', () => {
      expect(discountInCents(null, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, percentOff: 0 }, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, percentOff: -10 }, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, percentOff: 150 }, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, percentOff: '10' }, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, maxDiscountInCents: 0 }, 15000)).toEqual(0);
      expect(discountInCents({ ...offer, maxDiscountInCents: undefined }, 15000)).toEqual(0);
    });

    it('follows other settings: 20% off, at most $60', () => {
      const other = { ...offer, percentOff: 20, maxDiscountInCents: 6000 };
      expect(discountInCents(other, 15000)).toEqual(3000);
      expect(discountInCents(other, 50000)).toEqual(6000);
    });

    it('never takes off more than the item costs', () => {
      const everything = { ...offer, percentOff: 100, maxDiscountInCents: 100000 };
      expect(discountInCents(everything, 15000)).toEqual(15000);
    });
  });

  describe('what the pages show', () => {
    it('promoPriceInCents() is the item price with the discount taken off', () => {
      // $150.00 with the code: $135.00
      expect(promoPriceInCents(15000, offer)).toEqual(13500);
      // $500.00 with the code: $460.00
      expect(promoPriceInCents(50000, offer)).toEqual(46000);
      // $5,000.00 with the code: $4,960.00
      expect(promoPriceInCents(500000, offer)).toEqual(496000);
      expect(promoPriceInCents(500, offer)).toEqual(450);
    });

    it('getPromo() hands out the settings the texts mention', () => {
      expect(getPromo({ ...offer, code: ' grandopening ' })).toEqual({
        code: 'GRANDOPENING',
        percentOff: 10,
        maxDiscountInCents: 4000,
        endDate: '2027-07-31',
      });
      expect(getPromo({ ...offer, endDate: 'soon' }).endDate).toBe(null);
    });

    it('formatPromoEndDate() writes the last day as it was typed, on any machine', () => {
      const intl = {
        formatDate: (date, options) => new Intl.DateTimeFormat('en-US', options).format(date),
      };
      expect(formatPromoEndDate(intl, offer)).toEqual('July 31, 2027');
      expect(formatPromoEndDate(intl, { ...offer, endDate: '2027-01-01' })).toEqual(
        'January 1, 2027'
      );
      expect(formatPromoEndDate(intl, { ...offer, endDate: '' })).toBe(null);
    });

    it('promoKey() names one offer by its code and last day', () => {
      expect(promoKey(offer)).toEqual('GRANDOPENING|2027-07-31');
      expect(promoKey({ ...offer, code: 'spring', endDate: '2028-04-30' })).toEqual(
        'SPRING|2028-04-30'
      );
    });
  });

  describe('getPromoState(): on, ended or off', () => {
    it('follows the switch and the last day', () => {
      expect(getPromoState(offer, new Date('2027-07-01T12:00:00Z'))).toEqual('on');
      // 11:59 pm on July 31 in Los Angeles
      expect(getPromoState(offer, new Date('2027-08-01T06:59:00Z'))).toEqual('on');
      // Midnight: August 1 in Los Angeles
      expect(getPromoState(offer, new Date('2027-08-01T07:00:00Z'))).toEqual('ended');
      expect(getPromoState({ ...offer, on: false }, new Date('2027-07-01T12:00:00Z'))).toEqual(
        'off'
      );
    });

    it('reads the real settings file when no settings are passed in', () => {
      expect(['on', 'ended', 'off']).toContain(getPromoState());
    });
  });

  describe('promoErrorReason(): why the server refused a code', () => {
    it("reads the reason from the server's answer", () => {
      expect(promoErrorReason({ status: 400, statusText: 'heroDropPromo/used' })).toEqual('used');
      expect(promoErrorReason({ status: 400, statusText: 'heroDropPromo/expired' })).toEqual(
        'expired'
      );
    });

    it('gives null for every other error, so those are shown the usual way', () => {
      expect(promoErrorReason({ status: 409, statusText: 'Conflict' })).toBe(null);
      expect(promoErrorReason({ status: 500 })).toBe(null);
      expect(promoErrorReason({ statusText: 'not heroDropPromo/used' })).toBe(null);
      expect(promoErrorReason({ statusText: 42 })).toBe(null);
      expect(promoErrorReason(null)).toBe(null);
      expect(promoErrorReason(undefined)).toBe(null);
    });
  });

  describe('what the browser remembers', () => {
    const during = new Date('2027-07-01T12:00:00Z');
    const after = new Date('2027-08-01T07:00:00Z');

    beforeEach(() => {
      window.localStorage.clear();
      document.documentElement.classList.remove(PROMO_BAR_CLOSED_CLASS);
    });

    it('a visitor who never picked up the code gets nothing filled in', () => {
      expect(readRememberedPromoCode(offer, during)).toBe(null);
    });

    it('a visitor who copied the code gets it filled in at checkout', () => {
      rememberPromoCode(offer);
      expect(readRememberedPromoCode(offer, during)).toEqual('GRANDOPENING');
    });

    it('the code is written in capital letters whatever the settings say', () => {
      const lower = { ...offer, code: ' grandopening ' };
      rememberPromoCode(lower);
      expect(readRememberedPromoCode(lower, during)).toEqual('GRANDOPENING');
    });

    it('nothing is filled in once the offer is over or switched off', () => {
      rememberPromoCode(offer);
      expect(readRememberedPromoCode(offer, after)).toBe(null);
      expect(readRememberedPromoCode({ ...offer, on: false }, during)).toBe(null);
    });

    it('a code remembered from an older offer is not filled in for a new one', () => {
      rememberPromoCode({ ...offer, code: 'SPRING', endDate: '2027-04-30' });
      expect(readRememberedPromoCode(offer, during)).toBe(null);
    });

    it('forgetPromoCode() stops the filling in', () => {
      rememberPromoCode(offer);
      forgetPromoCode();
      expect(readRememberedPromoCode(offer, during)).toBe(null);
    });

    it('closing the bar hides it and is remembered for this offer only', () => {
      expect(isPromoBarClosed(offer)).toBe(false);

      closePromoBar(offer);

      expect(isPromoBarClosed(offer)).toBe(true);
      expect(document.documentElement.classList.contains(PROMO_BAR_CLOSED_CLASS)).toBe(true);
      expect(window.localStorage.getItem(PROMO_BAR_STORAGE_KEY)).toEqual('GRANDOPENING|2027-07-31');
      // A later offer shows its bar again
      expect(isPromoBarClosed({ ...offer, code: 'SPRING', endDate: '2028-04-30' })).toBe(false);
    });

    it('hidePromoBar() only hides: it does not remember', () => {
      hidePromoBar();
      expect(document.documentElement.classList.contains(PROMO_BAR_CLOSED_CLASS)).toBe(true);
      expect(isPromoBarClosed(offer)).toBe(false);
    });

    it('everything still works when the browser blocks storage', () => {
      const blocked = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const blockedRead = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });

      expect(() => rememberPromoCode(offer)).not.toThrow();
      expect(() => closePromoBar(offer)).not.toThrow();
      expect(readRememberedPromoCode(offer, during)).toBe(null);
      expect(isPromoBarClosed(offer)).toBe(false);
      // The bar is still hidden for this page view
      expect(document.documentElement.classList.contains(PROMO_BAR_CLOSED_CLASS)).toBe(true);

      blocked.mockRestore();
      blockedRead.mockRestore();
    });
  });

  describe('the real settings file', () => {
    it('has every setting in a form the offer can read', () => {
      expect(typeof promoSettings.on).toBe('boolean');
      expect(typeof promoSettings.code).toBe('string');
      expect(promoSettings.code.trim()).not.toEqual('');
      expect(promoSettings.percentOff).toBeGreaterThan(0);
      expect(promoSettings.percentOff).toBeLessThanOrEqual(100);
      expect(Number.isInteger(promoSettings.maxDiscountInCents)).toBe(true);
      expect(promoSettings.maxDiscountInCents).toBeGreaterThan(0);
      // Empty is allowed (it keeps the offer off); anything else must be a real date.
      expect(
        promoSettings.endDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(promoSettings.endDate)
      ).toBe(true);
    });
  });
});
