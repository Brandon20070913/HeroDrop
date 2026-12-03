import { dayInTimeZone, isGrandOpeningPromoOn } from './heroDropPromo';

const pacific = 'America/Los_Angeles';
const promoOn = {
  grandOpeningPromo: true,
  grandOpeningEndDate: '2027-01-15',
  grandOpeningTimeZone: pacific,
};

describe('heroDropPromo', () => {
  describe('dayInTimeZone()', () => {
    it('gives the day in the given time zone, not the UTC day', () => {
      // 07:30 UTC on Jan 16 is still 23:30 on Jan 15 in US Pacific time
      const date = new Date('2027-01-16T07:30:00Z');
      expect(dayInTimeZone(date, pacific)).toEqual('2027-01-15');
      expect(dayInTimeZone(date, 'UTC')).toEqual('2027-01-16');
    });

    it('uses UTC when the time zone is missing or unknown', () => {
      const date = new Date('2027-01-16T07:30:00Z');
      expect(dayInTimeZone(date)).toEqual('2027-01-16');
      expect(dayInTimeZone(date, '')).toEqual('2027-01-16');
      expect(dayInTimeZone(date, 'Not/AZone')).toEqual('2027-01-16');
    });
  });

  describe('isGrandOpeningPromoOn()', () => {
    it('is off when the switch is off, whatever the date says', () => {
      const config = { ...promoOn, grandOpeningPromo: false };
      expect(isGrandOpeningPromoOn(config, new Date('2027-01-01T12:00:00Z'))).toBe(false);
      expect(isGrandOpeningPromoOn({}, new Date('2027-01-01T12:00:00Z'))).toBe(false);
    });

    it('reads the real settings file when no settings are passed in', () => {
      // The owner turns the switch on and off, so this only checks that an answer comes back.
      expect(typeof isGrandOpeningPromoOn()).toBe('boolean');
    });

    it('is on with no end date', () => {
      const config = { ...promoOn, grandOpeningEndDate: '' };
      expect(isGrandOpeningPromoOn(config, new Date('2040-06-01T12:00:00Z'))).toBe(true);
    });

    it('is on before the end date and all through the last day', () => {
      expect(isGrandOpeningPromoOn(promoOn, new Date('2027-01-10T12:00:00Z'))).toBe(true);
      // 23:59 on the last day, Pacific time
      expect(isGrandOpeningPromoOn(promoOn, new Date('2027-01-16T07:59:00Z'))).toBe(true);
    });

    it('is off as soon as the last day is over', () => {
      // 00:00 on the day after, Pacific time
      expect(isGrandOpeningPromoOn(promoOn, new Date('2027-01-16T08:00:00Z'))).toBe(false);
      expect(isGrandOpeningPromoOn(promoOn, new Date('2027-03-01T12:00:00Z'))).toBe(false);
    });

    it('stays off when the end date cannot be read', () => {
      const now = new Date('2027-01-10T12:00:00Z');
      expect(isGrandOpeningPromoOn({ ...promoOn, grandOpeningEndDate: '1/15/2027' }, now)).toBe(
        false
      );
      expect(isGrandOpeningPromoOn({ ...promoOn, grandOpeningEndDate: 'soon' }, now)).toBe(false);
    });
  });
});
