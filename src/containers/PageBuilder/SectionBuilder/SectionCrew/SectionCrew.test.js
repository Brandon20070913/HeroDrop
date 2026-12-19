import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { fakeIntl } from '../../../../util/testData';
import { parseDay } from '../../../../util/capeswapHomeSections';
import configHomeSections from '../../../../config/configHomeSections';

import SectionCrew, { dayRangeText } from './SectionCrew';

const { screen, within } = testingLibrary;

const KEY = 'HeroDrop.homeSections.crew';

// The settings each test uses: two events (one long past), a Discord link and three news items
jest.mock('../../../../config/configHomeSections', () => ({
  __esModule: true,
  default: {
    sections: { crew: true },
    crew: {
      discordLink: '',
      maxEvents: 3,
      keepPastEventsDays: 60,
      events: [],
      news: [],
    },
  },
}));

const settings = configHomeSections.crew;

describe('SectionCrew', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-07T20:00:00Z'));
    settings.discordLink = '';
    settings.events = [
      { name: 'CapeSwap Grand Opening', start: '2027-01-20' },
      { name: 'Summer swap', start: '2026-07-01', end: '2026-07-03' },
      { name: 'Fall meetup', start: '2026-11-01' },
    ];
    settings.news = [
      {
        id: 'old',
        title: 'Older news',
        date: '2026-11-01',
        preview: 'Old preview',
        image: '/static/home/news-premium.jpg',
        link: '/p/about',
      },
      {
        id: 'new',
        title: 'Newest news',
        date: '2026-12-07',
        preview: 'New preview',
        image: '/static/home/news-opening-day.jpg',
        link: '/p/about',
      },
      { id: 'broken', title: 'No date', link: '/p/about' },
    ];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('signed out: the sign-up button, events upcoming first, and the two newest news cards', () => {
    render(<SectionCrew sectionId="capeswap-crew" />);

    const section = screen.getByRole('region', { name: `${KEY}.title` });
    expect(within(section).getByText(`${KEY}.events.signedOutText`)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: `${KEY}.events.signUp` })).toHaveAttribute(
      'href',
      '/signup'
    );

    // The summer event ended more than 60 days ago, so it is gone
    const lists = within(section).getAllByRole('list');
    const events = within(lists[0]).getAllByRole('listitem');
    expect(events).toHaveLength(2);
    expect(events[0]).toHaveTextContent('CapeSwap Grand Opening');
    expect(events[0]).toHaveTextContent(`${KEY}.events.upcoming`);
    expect(events[1]).toHaveTextContent('Fall meetup');
    expect(events[1]).toHaveTextContent(`${KEY}.events.past`);

    const cards = within(lists[1]).getAllByRole('listitem');
    expect(cards.map(c => within(c).getByRole('heading').textContent)).toEqual([
      'Newest news',
      'Older news',
    ]);
    expect(
      within(cards[0]).getByRole('link', { name: `${KEY}.news.readMoreLabel` })
    ).toHaveAttribute('href', '/p/about');
    expect(cards[0].querySelector('img')).toHaveAttribute('loading', 'lazy');
  });

  // CapeSwap launch switch: the launch event's day follows LAUNCH_BUYING_OPENS
  it('the launch event takes its day from the server, and keeps its own without an answer', () => {
    settings.events = [
      { name: 'CapeSwap Grand Opening', start: '2027-01-20', startsWhenBuyingOpens: true },
    ];
    const launch = { mode: 'sellers_only', buyingOpens: '2027-02-14' };
    const { unmount } = render(<SectionCrew sectionId="capeswap-crew" />, {
      initialState: { capeswapLaunchMode: { launch } },
    });
    const moved = screen.getByText('CapeSwap Grand Opening').closest('li');
    expect(moved.querySelector('time')?.getAttribute('dateTime') || moved.textContent).toMatch(
      /2027-02-14|Feb(ruary)? 14/
    );
    unmount();

    render(<SectionCrew sectionId="capeswap-crew" />);
    const kept = screen.getByText('CapeSwap Grand Opening').closest('li');
    expect(kept.querySelector('time')?.getAttribute('dateTime') || kept.textContent).toMatch(
      /2027-01-20|Jan(uary)? 20/
    );
  });

  it('signed in, no Discord link yet: "on the list" and no button', () => {
    render(<SectionCrew />, { initialState: { auth: { isAuthenticated: true } } });
    expect(screen.getByText(`${KEY}.events.signedInText`)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: `${KEY}.events.signUp` })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: `${KEY}.events.discordLabel` })
    ).not.toBeInTheDocument();
  });

  it('signed in with a Discord link: the button opens it in a new tab', () => {
    settings.discordLink = 'https://discord.gg/example';
    render(<SectionCrew />, { initialState: { auth: { isAuthenticated: true } } });
    const discord = screen.getByRole('link', { name: `${KEY}.events.discordLabel` });
    expect(discord).toHaveAttribute('href', 'https://discord.gg/example');
    expect(discord).toHaveAttribute('target', '_blank');
    expect(discord).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('no events: a short note instead of the list', () => {
    settings.events = [];
    render(<SectionCrew />);
    expect(screen.getByText(`${KEY}.events.none`)).toBeInTheDocument();
  });
});

describe('dayRangeText()', () => {
  const intl = {
    ...fakeIntl,
    locale: 'en-US',
    formatDate: (d, o) => new Intl.DateTimeFormat('en-US', o).format(d),
  };

  it('one day: with the weekday', () => {
    const day = parseDay('2027-01-20');
    expect(dayRangeText(intl, day, day)).toBe('Wed, Jan 20, 2027');
  });

  it('several days: a range', () => {
    const text = dayRangeText(intl, parseDay('2027-01-20'), parseDay('2027-01-22'));
    expect(text).toMatch(/Jan 20\s*–\s*22, 2027/);
  });
});

// Fix round 3 (Fix 5): the opening-day news card follows LAUNCH_MODE
describe('SectionCrew: the opening-day news card and LAUNCH_MODE', () => {
  const en = require('../../../../translations/en.json');
  const launchState = mode => ({
    capeswapLaunchMode: { launch: { mode, buyingOpens: '2027-01-20' } },
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T20:00:00Z'));
    settings.events = [
      { name: 'CapeSwap Grand Opening', start: '2027-01-20', startsWhenBuyingOpens: true },
    ];
    settings.news = [
      {
        id: 'opening-day',
        launchAware: true,
        title: 'CapeSwap opens on January 20, 2027',
        date: '2026-12-07',
        preview: 'Style guide words',
        image: '/static/home/news-opening-day.jpg',
        link: '/p/about',
      },
    ];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sellers_only: selling is open, and buying opens on January 20', () => {
    render(<SectionCrew sectionId="capeswap-crew" />, {
      messages: en,
      initialState: launchState('sellers_only'),
    });
    expect(screen.getByText('Buying opens January 20')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Selling is open now. Buying opens to every collector on January 20. Make your free account to be ready.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('CapeSwap is open')).not.toBeInTheDocument();
    expect(screen.queryByText(/Buying and selling are open/)).not.toBeInTheDocument();
  });

  it('open: CapeSwap is open', () => {
    render(<SectionCrew sectionId="capeswap-crew" />, {
      messages: en,
      initialState: launchState('open'),
    });
    expect(screen.getByText('CapeSwap is open')).toBeInTheDocument();
    expect(screen.queryByText('Buying opens January 20')).not.toBeInTheDocument();
  });
});
