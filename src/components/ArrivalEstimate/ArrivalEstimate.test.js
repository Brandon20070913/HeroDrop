import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import { arrivalWindow } from '../../util/capeswapFirstsCore';
import ArrivalEstimate from './ArrivalEstimate';

describe('arrivalWindow (fix #21)', () => {
  const at = iso => new Date(iso);
  it('starts from the ship-by date and adds 2 to 5 business days', () => {
    // Tuesday, Dec 8, 2026 in New York: ship by Fri Dec 11, arrives Tue Dec 15 to Fri Dec 18
    expect(
      arrivalWindow({
        now: at('2026-12-08T15:00:00Z'),
        timeZone: 'America/New_York',
        shipDays: 3,
        minTransitDays: 2,
        maxTransitDays: 5,
      })
    ).toEqual({ shipBy: '2026-12-11', from: '2026-12-15', to: '2026-12-18' });
  });

  it('skips weekends and US holidays, and uses the buyer’s "Ship after" day', () => {
    // Ship after Mon Dec 21: ship by Thu Dec 24, then Christmas (Fri) and the weekend are skipped
    expect(
      arrivalWindow({
        now: at('2026-12-08T15:00:00Z'),
        timeZone: 'America/New_York',
        shipDays: 3,
        minTransitDays: 2,
        maxTransitDays: 5,
        shipAfterDay: '2026-12-21',
      })
    ).toEqual({ shipBy: '2026-12-24', from: '2026-12-29', to: '2027-01-04' });
  });

  it('uses the buyer’s own day', () => {
    // 11 pm Monday in Los Angeles is already Tuesday in UTC
    const now = at('2026-12-08T07:00:00Z');
    const shared = { now, shipDays: 1, minTransitDays: 2, maxTransitDays: 5 };
    expect(arrivalWindow({ ...shared, timeZone: 'America/Los_Angeles' }).shipBy).toBe('2026-12-08');
    expect(arrivalWindow({ ...shared, timeZone: 'UTC' }).shipBy).toBe('2026-12-09');
  });
});

describe('ArrivalEstimate (fix #21)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('says "Arrives about Dec 15 to 18." with its estimate label', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
    const { container } = render(<ArrivalEstimate shipDays={3} />, { messages });
    expect(container.textContent).toBe('Arrives about Dec 15 to 18. Estimate for US addresses');
  });

  it('names both months across a month, and says only "Estimate" at checkout', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
    const { container } = render(
      <ArrivalEstimate shipDays={3} shipAfterDay="2026-12-21" atCheckout />,
      { messages }
    );
    expect(container.textContent).toBe('Arrives about Dec 29 to Jan 4. Estimate');
  });

  describe('while buying is closed (LAUNCH_MODE=sellers_only)', () => {
    const launch = mode => ({
      capeswapLaunchMode: { launch: { mode, buyingOpens: '2027-01-20' } },
    });

    it('says how fast the seller ships and when buying opens, with no arrival date', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-24T15:00:00Z'));
      const { container } = render(<ArrivalEstimate shipDays={3} />, {
        messages,
        initialState: launch('sellers_only'),
      });
      expect(container.textContent).toBe(
        'Ships within 3 business days of your order. Buying opens January 20.'
      );
    });

    it('uses the seller’s own days to ship', () => {
      const { container } = render(<ArrivalEstimate shipDays={1} />, {
        messages,
        initialState: launch('sellers_only'),
      });
      expect(container.textContent).toBe(
        'Ships within 1 business day of your order. Buying opens January 20.'
      );
    });

    it('goes back to the arrival dates by itself once buying is open', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
      const { container } = render(<ArrivalEstimate shipDays={3} />, {
        messages,
        initialState: launch('open'),
      });
      expect(container.textContent).toBe('Arrives about Dec 15 to 18. Estimate for US addresses');
    });
  });
});
