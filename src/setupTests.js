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
  ...jest.requireActual('./config/heroDropPromo'),
  on: false,
  endDate: '',
}));

// CapeSwap launch switch (LAUNCH_MODE): without the setting the site keeps buying closed
// (sellers_only). Tests of buying, checkout and offers expect buying open, so every test starts
// with LAUNCH_MODE=open. A test about the switch sets or deletes LAUNCH_MODE itself
// (server/api-util/capeswapLaunchMode.test.js).
if (process.env.LAUNCH_MODE == null) {
  process.env.LAUNCH_MODE = 'open';
}
