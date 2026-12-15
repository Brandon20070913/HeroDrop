const core = require('./capeswapFirstsCore');
const configFirsts = require('../config/configFirsts');

describe('Retail Check (3): the percent', () => {
  it('says 15% above retail for $270 against $235', () => {
    expect(core.retailCompare(27000, 23500, 2)).toEqual({ kind: 'above', percent: 15 });
  });
  it('says below retail, and "about" within 2% either way', () => {
    expect(core.retailCompare(20000, 23500, 2)).toEqual({ kind: 'below', percent: 15 });
    expect(core.retailCompare(23970, 23500, 2)).toEqual({ kind: 'about', percent: 0 });
    expect(core.retailCompare(23030, 23500, 2)).toEqual({ kind: 'about', percent: 0 });
    expect(core.retailCompare(24000, 23500, 2)).toEqual({ kind: 'above', percent: 2 });
  });
  it('says nothing without both prices', () => {
    expect(core.retailCompare(27000, null)).toBe(null);
    expect(core.retailCompare(27000, 0)).toBe(null);
  });
});

describe('Retail Check (3): when the percent shows', () => {
  const rules = { maxYearsAgo: 5, maxPercent: 300, thisYear: 2026 };
  const above = percent => ({ kind: 'above', percent });
  it('shows it for an item released up to 5 years ago and up to 300% above retail', () => {
    expect(core.showsRetailPercent(above(15), 2021, rules)).toBe(true);
    expect(core.showsRetailPercent(above(300), '2024', rules)).toBe(true);
    expect(core.showsRetailPercent(above(15), null, rules)).toBe(true);
    expect(core.showsRetailPercent({ kind: 'below', percent: 90 }, 2026, rules)).toBe(true);
  });
  it('hides it for an item released more than 5 years ago, or more than 300% above retail', () => {
    expect(core.showsRetailPercent(above(15), 2020, rules)).toBe(false);
    expect(core.showsRetailPercent(above(33233), 1991, rules)).toBe(false);
    expect(core.showsRetailPercent(above(301), null, rules)).toBe(false);
    expect(core.showsRetailPercent(above(301), '', rules)).toBe(false);
    expect(core.showsRetailPercent({ kind: 'below', percent: 15 }, '1991', rules)).toBe(false);
  });
  it('shows nothing without a comparison', () => {
    expect(core.showsRetailPercent(null, 2024, rules)).toBe(false);
  });
});

describe('In-Hand Promise (8): the words that block saving', () => {
  const words = configFirsts.preorderWords;
  it.each([
    'Batman 1/6 PREORDER',
    'pre-order: ships in March',
    'Pre order Joker',
    'Presale exclusive',
    'pre-sale',
    'COMING SOON from Sideshow',
    'Preordered, arrives in May',
  ])('blocks "%s"', text => {
    expect(core.findPreorderWords(text, words)).not.toBe(null);
  });
  it.each(['Representative statue', 'Spider-Man in hand', 'comingsoon', 'Present day'])(
    'lets "%s" through',
    text => {
      expect(core.findPreorderWords(text, words)).toBe(null);
    }
  );
});

describe('In-Hand Promise (8): ship-by dates', () => {
  it('knows the observed US federal holidays', () => {
    const h2026 = core.usFederalHolidays(2026);
    expect(h2026.has('2026-07-03')).toBe(true); // July 4 is a Saturday
    expect(h2026.has('2026-11-26')).toBe(true); // Thanksgiving
    expect(h2026.has('2026-12-25')).toBe(true);
    const h2027 = core.usFederalHolidays(2027);
    expect(h2027.has('2027-12-24')).toBe(true); // Christmas on a Saturday
    expect(h2027.has('2027-12-31')).toBe(true); // New Year's Day 2028 on a Saturday
    expect(h2027.has('2027-06-18')).toBe(true); // Juneteenth on a Saturday
  });

  it('adds 3 business days, skipping weekends and holidays', () => {
    expect(core.addBusinessDays('2026-12-08', 3)).toBe('2026-12-11'); // Tue -> Fri
    expect(core.addBusinessDays('2026-12-10', 3)).toBe('2026-12-15'); // Thu -> Tue
    expect(core.addBusinessDays('2026-12-22', 3)).toBe('2026-12-28'); // over Christmas
    expect(core.addBusinessDays('2026-11-25', 3)).toBe('2026-12-01'); // over Thanksgiving
    expect(core.addBusinessDays('2026-12-31', 3)).toBe('2027-01-06'); // over New Year's Day
    expect(core.addBusinessDays('2026-12-12', 3)).toBe('2026-12-16'); // from a Saturday
  });

  it("uses the buyer's time zone", () => {
    // 11 PM Tuesday in Los Angeles is already Wednesday in New York
    const now = new Date('2026-12-09T07:00:00Z');
    const la = core.shipByDate({
      now,
      timeZone: 'America/Los_Angeles',
      businessDays: 3,
      countdownHours: 6,
    });
    const ny = core.shipByDate({
      now,
      timeZone: 'America/New_York',
      businessDays: 3,
      countdownHours: 6,
    });
    expect(la.shipBy).toBe('2026-12-11');
    expect(ny.shipBy).toBe('2026-12-14');
  });

  it('shows the countdown only in the last 6 hours before the date moves', () => {
    const at = iso =>
      core.shipByDate({
        now: new Date(iso),
        timeZone: 'America/New_York',
        businessDays: 3,
        countdownHours: 6,
      });
    // Tuesday 6:40 PM in New York: 5 hrs 20 min to midnight
    expect(at('2026-12-08T23:40:00Z')).toEqual({ shipBy: '2026-12-11', minutesLeft: 320 });
    // Tuesday noon: too early
    expect(at('2026-12-08T17:00:00Z').minutesLeft).toBe(null);
    // Saturday 8 PM: Sunday gives the same date, so no countdown
    expect(at('2026-12-13T01:00:00Z')).toEqual({ shipBy: '2026-12-16', minutesLeft: null });
  });

  it('starts from the later day the buyer picked', () => {
    const result = core.shipByDate({
      now: new Date('2026-12-08T17:00:00Z'),
      timeZone: 'America/New_York',
      businessDays: 3,
      countdownHours: 6,
      shipAfterDay: '2026-12-21',
    });
    expect(result).toEqual({ shipBy: '2026-12-24', minutesLeft: null });
  });
});

describe('Delivery Heads-Up (9)', () => {
  // The site's shipping rule: signature over $500
  const rules = { liftPounds: 40, liftLongestInches: 36, signatureOverCents: 50000 };
  it('writes the box in both units', () => {
    expect(
      core.boxHeadsUp({ weightLb: 28, lengthIn: 30, widthIn: 20, heightIn: 18 }, 27000, rules)
    ).toEqual({
      weightLb: 28,
      weightKg: 12.7,
      inches: [30, 20, 18],
      centimeters: [76, 51, 46],
      twoPersonLift: false,
      signatureNeeded: false,
    });
  });
  it('adds the tags', () => {
    const heavy = core.boxHeadsUp(
      { weightLb: 40, lengthIn: 20, widthIn: 20, heightIn: 20 },
      50001,
      rules
    );
    expect(heavy.twoPersonLift).toBe(true);
    expect(heavy.signatureNeeded).toBe(true);
    const long = core.boxHeadsUp(
      { weightLb: 5, lengthIn: 36, widthIn: 8, heightIn: 8 },
      50000,
      rules
    );
    expect(long.twoPersonLift).toBe(true);
    expect(long.signatureNeeded).toBe(false);
  });
  it('is hidden when a number is missing', () => {
    expect(core.boxHeadsUp({ weightLb: 28, lengthIn: 30, widthIn: 20 }, 27000, rules)).toBe(null);
  });
});

describe('Box Condition Map (1)', () => {
  it('keeps only good dots, at most 12, with short notes', () => {
    const dots = [
      { face: 'front', x: 0.25, y: 0.5, type: 'dent', imageIndex: 3, note: 'x'.repeat(80) },
      { face: 'back', x: 0.2, y: 0.2, type: 'dent' },
      { face: 'top', x: 1.5, y: 0.2, type: 'tear' },
      { face: 'side', x: 0.1234, y: 0.9, type: 'window-scratch', imageIndex: 9 },
    ];
    const clean = core.cleanBoxFlaws(dots, { maxDots: 12, noteMax: 60, imageCount: 5 });
    expect(clean).toEqual([
      { face: 'front', x: 0.25, y: 0.5, type: 'dent', imageIndex: 3, note: 'x'.repeat(60) },
      { face: 'side', x: 0.123, y: 0.9, type: 'window-scratch', imageIndex: null, note: '' },
    ]);
    const many = Array.from({ length: 20 }, () => ({
      face: 'front',
      x: 0.5,
      y: 0.5,
      type: 'other',
    }));
    expect(core.cleanBoxFlaws(many, { maxDots: 12 })).toHaveLength(12);
  });
  it('puts the dots in reading order', () => {
    const sorted = core.sortBoxFlaws([
      { face: 'top', x: 0.1, y: 0.1 },
      { face: 'front', x: 0.9, y: 0.1 },
      { face: 'front', x: 0.1, y: 0.8 },
      { face: 'front', x: 0.2, y: 0.12 },
    ]);
    expect(sorted.map(d => `${d.face}-${d.x}`)).toEqual([
      'front-0.2',
      'front-0.9',
      'front-0.1',
      'top-0.1',
    ]);
  });
});

describe('Pick Your Arrival (12): the "Ship after" days', () => {
  const rules = {
    maxDays: configFirsts.shipAfterMaxDays,
    cancelDays: configFirsts.autoCancelDays,
    marginDays: configFirsts.shipAfterMarginDays,
    businessDays: configFirsts.shipBusinessDays,
  };

  it('keeps the ship-by date at least a day before the 14-day automatic cancel', () => {
    // Tue, Dec 8: the latest day is Wed, Dec 16, which ships by Mon, Dec 21 (cancel: Dec 22)
    expect(core.shipAfterRange({ ...rules, today: '2026-12-08' })).toEqual({
      first: '2026-12-09',
      last: '2026-12-16',
    });
    // Christmas (Fri) and the weekend are skipped: Mon, Dec 28 ships by Thu, Dec 31
    expect(core.shipAfterRange({ ...rules, today: '2026-12-21' })).toEqual({
      first: '2026-12-22',
      last: '2026-12-28',
    });
  });

  it('never goes past the most days ahead, and says when no later day fits', () => {
    const long = { ...rules, cancelDays: 60 };
    expect(core.shipAfterRange({ ...long, today: '2026-12-08' }).last).toBe('2026-12-22');
    expect(core.shipAfterRange({ ...rules, cancelDays: 4, today: '2026-12-08' })).toBe(null);
  });

  it('checks a day, and writes it for the emails', () => {
    expect(core.isShipAfterAllowed('2026-12-16', { ...rules, today: '2026-12-08' })).toBe(true);
    expect(core.isShipAfterAllowed('2026-12-17', { ...rules, today: '2026-12-08' })).toBe(false);
    expect(core.isShipAfterAllowed('2026-12-08', { ...rules, today: '2026-12-08' })).toBe(false);
    expect(core.isCalendarDay('2026-02-30')).toBe(false);
    expect(core.isCalendarDay('2026-12-21')).toBe(true);
    expect(core.dayLabel('2026-12-21')).toBe('Mon, Dec 21');
    expect(core.addCalendarDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});
