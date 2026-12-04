// HeroDrop: every test starts with the grand opening offer switched off.
//
// The real settings (config/heroDropPromo.js) have a last day, and the owner changes them.
// Without this, pages in tests would grow a grand opening bar until that day and lose it after,
// so tests could start failing on a calendar date or after a settings change.
//
// A test that is about the offer switches it on for itself, at the top of its own file:
//   jest.mock('<path to>/config/heroDropPromo', () => ({ on: true, ... }));
// A test that checks the real settings file reads it with jest.unmock(...).
jest.mock('./config/heroDropPromo', () => ({
  on: false,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '',
  timeZone: 'America/Los_Angeles',
}));
