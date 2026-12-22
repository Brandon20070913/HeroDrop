import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';

import SectionNews, { getConsoleSlides, isWithinSlideDates } from './SectionNews';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, act, fireEvent, within } = testingLibrary;

const SLIDE_MS = 3000;
const INTRO_MS = 8000;

// The test browser has no pointer events of its own. This stands in for them, so a test can say
// whether the pointer is a mouse or a finger.
class TestPointerEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.pointerType = init.pointerType || '';
  }
}

// What the browser answers when asked whether the visitor wants reduced motion
const setReducedMotion = wantsLess => {
  window.matchMedia = jest.fn(query => ({
    matches: wantsLess && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
};

const setPageHidden = hidden => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

const wait = ms => act(() => jest.advanceTimersByTime(ms));

const slider = () => screen.getByRole('region', { name: 'CapeSwap news' });
// The slide on show is the only one screen readers can reach. Its name is "2 of 3".
const showing = () =>
  within(slider())
    .getByRole('group')
    .getAttribute('aria-label');
const allSlides = () => [...slider().querySelectorAll('[aria-roledescription="slide"]')];
// The slides after the first one, which says what CapeSwap is
const laterSlides = () => allSlides().slice(1);
const stage = () => slider().firstChild;
const button = name => screen.getByRole('button', { name });
const dot = number => button(`Go to slide ${number}`);

const swipe = (fromX, toX, fromY = 200, toY = 200) => {
  fireEvent.touchStart(stage(), { touches: [{ clientX: fromX, clientY: fromY }] });
  fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: toX, clientY: toY }] });
};

// A picture as Console hands it over
const consolePicture = alt => ({
  fieldType: 'image',
  alt,
  image: {
    id: 'picture-1',
    type: 'imageAsset',
    attributes: {
      variants: {
        original800: { url: 'https://example.com/shelf-800.jpg', width: 800, height: 400 },
        original2400: { url: 'https://example.com/shelf-2400.jpg', width: 2400, height: 1200 },
      },
    },
  },
});

const consoleBlock = (blockId, extra) => ({
  blockType: 'defaultBlock',
  blockId,
  ...extra,
});

const consoleBlocks = [
  consoleBlock('drop', {
    media: consolePicture('A shelf of boxed figures'),
    title: { fieldType: 'heading3', content: 'Friday drop.' },
    text: { fieldType: 'markdown', content: 'Fifty new listings at noon.' },
    callToAction: { fieldType: 'internalButtonLink', content: 'See the drop', href: '/s' },
  }),
  consoleBlock('guide', {
    title: { fieldType: 'heading3', content: 'Packing guide.' },
    text: { fieldType: 'markdown', content: 'Ship it safe.\n\nBubble wrap is your friend.' },
    callToAction: {
      fieldType: 'externalButtonLink',
      content: 'Read it',
      href: 'https://example.com/packing',
    },
  }),
];

const renderNews = (props, initialState) =>
  render(<SectionNews sectionId="news" {...props} />, { messages, initialState });

// Three plain slides for the tests of how the slider moves and changes. (While buying is open,
// the site's own starter slides are two: the offer and the Guarantee.)
const threeSlides = {
  secondsPerSlide: 3,
  timeZone: 'America/Los_Angeles',
  starterSlides: [
    { id: 'grand-opening', offer: true, color: 'ink' },
    { id: 'one', color: 'ink', titleKey: 'HeroDrop.news.guarantee.title' },
    { id: 'two', color: 'ink', titleKey: 'HeroDrop.home.startSelling' },
  ],
};

// The launch switch as the server hands it over (server/dataLoader.js)
const launchState = mode => ({
  capeswapLaunchMode: { launch: { mode, buyingOpens: '2027-01-20' } },
});

describe('SectionNews: the news slider on the home page', () => {
  const browserPointerEvent = window.PointerEvent;

  beforeAll(() => {
    window.PointerEvent = TestPointerEvent;
  });

  afterAll(() => {
    window.PointerEvent = browserPointerEvent;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    setReducedMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.matchMedia;
    delete document.visibilityState;
  });

  describe('the starter slides', () => {
    it('shows, after the first slide, the offer and the Guarantee ("List it free." is gone)', () => {
      renderNews();
      const [offer, guarantee] = laterSlides();
      expect(allSlides()).toHaveLength(3);

      expect(within(offer).getByRole('heading', { level: 2, hidden: true })).toHaveTextContent(
        '10% off your first order.'
      );
      expect(screen.queryByText('List it free.')).not.toBeInTheDocument();
      expect(
        screen.queryByText("CapeSwap keeps 10% of the item price when it sells. That's it.")
      ).not.toBeInTheDocument();

      expect(within(guarantee).getByRole('heading', { level: 2, hidden: true })).toHaveTextContent(
        'The CapeSwap Guarantee.'
      );
      expect(
        within(guarantee).getByText(
          'Get what you ordered or your money back. Sellers are protected too.'
        )
      ).toBeInTheDocument();
      expect(
        within(guarantee).getByText('We check every claim before a refund.')
      ).toBeInTheDocument();
      expect(within(guarantee).getByRole('link', { hidden: true })).toHaveTextContent(
        'How it works'
      );
      // The Returns and refunds page is the CapeSwap Guarantee page
      expect(within(guarantee).getByRole('link', { hidden: true })).toHaveAttribute(
        'href',
        '/p/returns-and-refunds'
      );
    });

    it('writes the offer slide from the coupon settings: percent, code, cap and the real last day', () => {
      renderNews();
      fireEvent.click(button('Next slide'));
      const offer = laterSlides()[0];

      expect(within(offer).getByText('GRAND OPENING')).toBeInTheDocument();
      expect(within(offer).getByText('10% off your first order.')).toBeInTheDocument();
      expect(within(offer).getByText('Use code GRANDOPENING at checkout.')).toBeInTheDocument();
      expect(
        within(offer).getByText('First order only. Max $25 off. Ends December 31, 2999.')
      ).toBeInTheDocument();
      expect(within(offer).getByRole('link', { name: 'Shop now' })).toHaveAttribute('href', '/s');
    });

    it('"Shop now" on the offer slide remembers the code for checkout', () => {
      window.localStorage.clear();
      renderNews();

      // The slide has two links: the button and the terms
      fireEvent.click(button('Next slide'));
      fireEvent.click(within(laterSlides()[0]).getByRole('link', { name: 'Shop now' }));

      expect(window.localStorage.getItem('heroDropPromoCode')).toBeTruthy();
    });

    it('leaves the offer slide out when the offer is over', () => {
      renderNews({ showOffer: false });

      expect(allSlides()).toHaveLength(2);
      expect(screen.queryByText('10% off your first order.')).not.toBeInTheDocument();
      expect(showing()).toBe('1 of 2');
      expect(within(allSlides()[1]).getByText('The CapeSwap Guarantee.')).toBeInTheDocument();
    });

    it('gives every slide the CapeSwap look: ink with a yellow dot pattern, no picture', () => {
      renderNews();
      const [intro, offer, guarantee] = allSlides();

      expect(intro).toHaveClass('ink');
      expect(offer).toHaveClass('ink');
      expect(guarantee).toHaveClass('ink');
      expect(slider().querySelector('img')).not.toBeInTheDocument();
    });

    it('shows a slide only from its start date and through its end date', () => {
      const settings = {
        secondsPerSlide: 3,
        timeZone: 'America/Los_Angeles',
        starterSlides: [
          { id: 'always', titleKey: 'HeroDrop.news.guarantee.title' },
          {
            id: 'later',
            titleKey: 'HeroDrop.home.startSelling',
            startDate: '2027-01-15',
          },
          {
            id: 'over',
            titleKey: 'HeroDrop.home.startSelling',
            endDate: '2027-01-10',
          },
        ],
      };
      // Jan 12, 2027, 10:00 in Los Angeles
      renderNews({ settings, showOffer: false, now: new Date('2027-01-12T18:00:00Z') });
      expect(allSlides()).toHaveLength(1);
      expect(within(allSlides()[0]).getByText('The CapeSwap Guarantee.')).toBeInTheDocument();
      // One slide: no arrows, no dots, no pause button
      expect(screen.queryByRole('button', { name: 'Next slide' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Go to slide 1' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pause the slides' })).not.toBeInTheDocument();
    });
  });

  describe('the first slide: what CapeSwap is (Rival Radar, finding 9)', () => {
    const intro = () => allSlides()[0];

    it('says, in order: the headline, the line, three chips and two buttons', () => {
      renderNews({}, launchState('sellers_only'));
      expect(showing()).toBe('1 of 4');
      expect(within(intro()).getByRole('heading', { level: 1 })).toHaveTextContent(
        'Buy and sell collectibles from the universes you love.'
      );
      const chips = within(intro())
        .getAllByRole('listitem')
        .map(chip => chip.textContent);
      expect(chips).toEqual([
        'CapeSwap Guarantee',
        'No buyer fees',
        'Free to list, 10% when it sells',
      ]);
      const links = within(intro()).getAllByRole('link');
      expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual([
        ['Start selling', '/sell'],
        ['Browse listings', '/s'],
      ]);
    });

    it('is the only big headline on the slider', () => {
      renderNews({}, launchState('sellers_only'));
      expect(slider().querySelectorAll('h1')).toHaveLength(1);
      expect(
        screen.getAllByText('Buy and sell collectibles from the universes you love.')
      ).toHaveLength(1);
    });

    it('says "Shop now" once buying is open', () => {
      renderNews({}, launchState('open'));
      const links = within(intro()).getAllByRole('link');
      expect(links.map(link => link.textContent)).toEqual(['Start selling', 'Shop now']);
      expect(links[1]).toHaveAttribute('href', '/s');
    });

    it('sends a signed-in member to the sell form', () => {
      renderNews({}, { ...launchState('sellers_only'), auth: { isAuthenticated: true } });
      expect(within(intro()).getByRole('link', { name: 'Start selling' })).toHaveAttribute(
        'href',
        '/l/new'
      );
    });

    it('stays 8 seconds', () => {
      renderNews({}, launchState('sellers_only'));
      wait(INTRO_MS - 1);
      expect(showing()).toBe('1 of 4');
      wait(1);
      expect(showing()).toBe('2 of 4');
    });
  });

  describe('the launch announcement (LAUNCH_MODE sellers_only)', () => {
    const ANNOUNCEMENT_MS = 10000;
    const paragraphs = [
      'CapeSwap is excited to prelaunch for sellers only before the grand opening on January 20th, 2027.',
      'CapeSwap is a fan-to-fan marketplace where fans sell and buy collectibles.',
      'If you are looking for a place to sell your collectibles and suit up your shelf, then come check out capeswap.com!',
      'We are planning a giveaway contest, monthly events and more to come!',
    ];

    // Opens the announcement by hand: it is the second slide
    const renderAtAnnouncement = () => {
      renderNews({}, launchState('sellers_only'));
      fireEvent.click(dot(2));
    };

    it('comes second, then "Buying opens", then the Guarantee', () => {
      renderNews({}, launchState('sellers_only'));
      const [announcement, buyingOpens, guarantee] = laterSlides();
      expect(allSlides()).toHaveLength(4);

      expect(
        within(announcement).getByRole('heading', { level: 2, hidden: true })
      ).toHaveTextContent('Finally, CapeSwap is here!');
      expect(within(buyingOpens).getByText('Buying opens January 20')).toBeInTheDocument();
      expect(within(guarantee).getByText('The CapeSwap Guarantee.')).toBeInTheDocument();
      // No "List it free." slide, and the offer waits for opening day
      expect(screen.queryByText('List it free.')).not.toBeInTheDocument();
      expect(screen.queryByText('10% off your first order.')).not.toBeInTheDocument();
    });

    it('has the four paragraphs word for word, with the date and the address in yellow', () => {
      renderNews({}, launchState('sellers_only'));
      const announcement = laterSlides()[0];
      const shown = [...announcement.querySelectorAll('p')].map(p => p.textContent);
      expect(shown).toEqual(paragraphs);

      const yellow = [...announcement.querySelectorAll('strong')];
      expect(yellow.map(words => words.textContent)).toEqual([
        'January 20th, 2027.',
        'capeswap.com!',
      ]);
      yellow.forEach(words => expect(words).toHaveClass('highlight'));
    });

    it('has one "Start selling" button to the Sell page, the same link as the top bar\'s Sell', () => {
      renderAtAnnouncement();
      const announcement = laterSlides()[0];
      const links = within(announcement).getAllByRole('link');

      expect(links).toHaveLength(1);
      expect(links[0]).toHaveTextContent('Start selling');
      expect(links[0]).toHaveAttribute('href', '/sell');
      expect(links[0]).toHaveClass('button');
    });

    it('has its own look: the announcement colors, no dot pattern', () => {
      renderNews({}, launchState('sellers_only'));
      const announcement = laterSlides()[0];

      expect(announcement).toHaveClass('announcement');
      expect(announcement).not.toHaveClass('ink');
    });

    it('is gone by itself once LAUNCH_MODE is open', () => {
      renderNews({}, launchState('open'));

      expect(screen.queryByText('Finally, CapeSwap is here!')).not.toBeInTheDocument();
      expect(allSlides()).toHaveLength(3);
      expect(within(allSlides()[1]).getByText('10% off your first order.')).toBeInTheDocument();
      // and its font is not asked for
      act(() => jest.runOnlyPendingTimers());
      expect(document.head.querySelector('link[rel="preload"][href*="anton"]')).toBeNull();
    });

    it('stays 10 seconds; the other slides keep their 3 seconds', () => {
      renderNews({}, launchState('sellers_only'));
      wait(INTRO_MS);
      expect(showing()).toBe('2 of 4');

      wait(ANNOUNCEMENT_MS - 1);
      expect(showing()).toBe('2 of 4');
      wait(1);
      expect(showing()).toBe('3 of 4');
      wait(SLIDE_MS);
      expect(showing()).toBe('4 of 4');
      wait(SLIDE_MS);
      // Around again: the first slide, then 10 seconds once more
      expect(showing()).toBe('1 of 4');
      wait(INTRO_MS);
      expect(showing()).toBe('2 of 4');
      wait(ANNOUNCEMENT_MS - 1);
      expect(showing()).toBe('2 of 4');
      wait(1);
      expect(showing()).toBe('3 of 4');
    });

    it('also gets 10 seconds when it is reached by hand', () => {
      renderNews({}, launchState('sellers_only'));

      fireEvent.click(dot(3));
      fireEvent.click(button('Previous slide'));
      expect(showing()).toBe('2 of 4');
      wait(ANNOUNCEMENT_MS - 1);
      expect(showing()).toBe('2 of 4');
      wait(1);
      expect(showing()).toBe('3 of 4');
    });

    it('waits while the mouse is over it, while its button is selected with the keyboard, and after pause', () => {
      renderAtAnnouncement();

      fireEvent.pointerEnter(slider(), { pointerType: 'mouse' });
      wait(ANNOUNCEMENT_MS * 3);
      expect(showing()).toBe('2 of 4');
      fireEvent.pointerLeave(slider(), { pointerType: 'mouse' });

      fireEvent.keyDown(document.body, { key: 'Tab' });
      const startSelling = within(allSlides()[1]).getByRole('link', { name: 'Start selling' });
      act(() => startSelling.focus());
      wait(ANNOUNCEMENT_MS * 3);
      expect(showing()).toBe('2 of 4');
      act(() => startSelling.blur());

      fireEvent.click(button('Pause the slides'));
      wait(ANNOUNCEMENT_MS * 3);
      expect(showing()).toBe('2 of 4');

      fireEvent.click(button('Play the slides'));
      wait(ANNOUNCEMENT_MS);
      expect(showing()).toBe('3 of 4');
    });

    it('asks for its headline font early, only while it shows', () => {
      renderNews({}, launchState('sellers_only'));
      act(() => jest.runOnlyPendingTimers());
      const preload = document.head.querySelector('link[rel="preload"][href*="anton"]');
      expect(preload).not.toBeNull();
      expect(preload.getAttribute('href')).toMatch(/anton-latin-400-normal\.woff2$/);
      expect(preload).toHaveAttribute('type', 'font/woff2');
      expect(preload).toHaveAttribute('crossorigin', 'anonymous');
    });
  });

  describe('isWithinSlideDates()', () => {
    it('counts both days, and ignores a missing or badly written date', () => {
      const slide = { startDate: '2027-01-15', endDate: '2027-01-20' };
      expect(isWithinSlideDates(slide, '2027-01-14')).toBe(false);
      expect(isWithinSlideDates(slide, '2027-01-15')).toBe(true);
      expect(isWithinSlideDates(slide, '2027-01-20')).toBe(true);
      expect(isWithinSlideDates(slide, '2027-01-21')).toBe(false);
      expect(isWithinSlideDates({}, '2027-01-21')).toBe(true);
      expect(isWithinSlideDates({ endDate: 'Jan 1' }, '2027-01-21')).toBe(true);
    });
  });

  describe('moving by itself', () => {
    it('goes to the next slide every 3 seconds, and back to the first after the last', () => {
      renderNews({ settings: threeSlides });
      expect(showing()).toBe('1 of 3');

      wait(SLIDE_MS - 1);
      expect(showing()).toBe('1 of 3');
      wait(1);
      expect(showing()).toBe('2 of 3');
      wait(SLIDE_MS);
      expect(showing()).toBe('3 of 3');
      wait(SLIDE_MS);
      expect(showing()).toBe('1 of 3');
    });

    it('uses the number of seconds from the settings file', () => {
      const settings = {
        secondsPerSlide: 5,
        starterSlides: [
          { id: 'a', titleKey: 'HeroDrop.news.guarantee.title' },
          { id: 'b', titleKey: 'HeroDrop.home.startSelling' },
        ],
      };
      renderNews({ settings });

      wait(4999);
      expect(showing()).toBe('1 of 2');
      wait(1);
      expect(showing()).toBe('2 of 2');
    });

    it('never moves by itself when the device asks for reduced motion, and shows no pause button', () => {
      setReducedMotion(true);
      renderNews({ settings: threeSlides });

      wait(SLIDE_MS * 10);
      expect(showing()).toBe('1 of 3');
      expect(screen.queryByRole('button', { name: 'Pause the slides' })).not.toBeInTheDocument();

      // By hand it still works
      fireEvent.click(button('Next slide'));
      expect(showing()).toBe('2 of 3');
    });

    it('waits while the mouse is over the slider, and goes on after it leaves', () => {
      renderNews({ settings: threeSlides });

      fireEvent.pointerEnter(slider(), { pointerType: 'mouse' });
      wait(SLIDE_MS * 5);
      expect(showing()).toBe('1 of 3');

      fireEvent.pointerLeave(slider(), { pointerType: 'mouse' });
      wait(SLIDE_MS - 1);
      expect(showing()).toBe('1 of 3');
      wait(1);
      expect(showing()).toBe('2 of 3');
    });

    it('does not wait for a finger that came and went: a touch never "leaves" the slider again', () => {
      renderNews({ settings: threeSlides });

      fireEvent.pointerEnter(slider(), { pointerType: 'touch' });
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    // User friction #1
    it('waits while a finger rests on the slide, and starts the wait over when it lifts', () => {
      renderNews({ settings: threeSlides });

      wait(SLIDE_MS - 1000);
      fireEvent.touchStart(stage(), { touches: [{ clientX: 200, clientY: 200 }] });
      wait(SLIDE_MS * 5);
      expect(showing()).toBe('1 of 3');

      fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 200, clientY: 200 }] });
      wait(SLIDE_MS - 1);
      expect(showing()).toBe('1 of 3');
      wait(1);
      expect(showing()).toBe('2 of 3');
    });

    it('goes on again when the browser cancels the touch', () => {
      renderNews({ settings: threeSlides });

      fireEvent.touchStart(stage(), { touches: [{ clientX: 200, clientY: 200 }] });
      wait(SLIDE_MS * 2);
      fireEvent.touchCancel(stage());
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    it('waits while a control is selected with the keyboard, and goes on when the selection leaves', () => {
      renderNews({ settings: threeSlides });

      fireEvent.keyDown(document.body, { key: 'Tab' });
      act(() => button('Next slide').focus());
      wait(SLIDE_MS * 5);
      expect(showing()).toBe('1 of 3');

      act(() => button('Next slide').blur());
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    it('waits when the browser shows the selection, also without a key press', () => {
      renderNews({ settings: threeSlides });
      const next = button('Next slide');
      const matches = next.matches.bind(next);
      next.matches = selector => selector === ':focus-visible' || matches(selector);

      fireEvent.pointerDown(document.body);
      act(() => next.focus());
      wait(SLIDE_MS * 3);
      expect(showing()).toBe('1 of 3');
    });

    it('does not wait when a control was only clicked with the mouse', () => {
      renderNews({ settings: threeSlides });
      // As browsers do after a click: the selection is not shown
      const next = button('Next slide');
      const matches = next.matches.bind(next);
      next.matches = selector => selector !== ':focus-visible' && matches(selector);

      fireEvent.pointerDown(button('Next slide'));
      act(() => button('Next slide').focus());
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    it('waits while the page is in a background tab', () => {
      renderNews({ settings: threeSlides });

      setPageHidden(true);
      wait(SLIDE_MS * 5);
      expect(showing()).toBe('1 of 3');

      setPageHidden(false);
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    it('stops with the pause button and goes on with the play button', () => {
      renderNews({ settings: threeSlides });

      fireEvent.click(button('Pause the slides'));
      wait(SLIDE_MS * 5);
      expect(showing()).toBe('1 of 3');
      expect(screen.queryByRole('button', { name: 'Pause the slides' })).not.toBeInTheDocument();

      fireEvent.click(button('Play the slides'));
      wait(SLIDE_MS);
      expect(showing()).toBe('2 of 3');
    });

    it('reads a new slide out to screen readers only while it is not moving by itself', () => {
      renderNews({ settings: threeSlides });
      const track = allSlides()[0].parentElement;
      expect(track).toHaveAttribute('aria-live', 'off');

      fireEvent.click(button('Pause the slides'));
      expect(track).toHaveAttribute('aria-live', 'polite');
    });
  });

  describe('changing it by hand', () => {
    it('the arrow buttons go to the next and the previous slide, around the ends', () => {
      renderNews({ settings: threeSlides });

      fireEvent.click(button('Next slide'));
      expect(showing()).toBe('2 of 3');
      fireEvent.click(button('Previous slide'));
      expect(showing()).toBe('1 of 3');
      // Before the first comes the last
      fireEvent.click(button('Previous slide'));
      expect(showing()).toBe('3 of 3');
      // After the last comes the first
      fireEvent.click(button('Next slide'));
      expect(showing()).toBe('1 of 3');
    });

    it('the dots show which slide is on, and a click on a dot goes to its slide', () => {
      renderNews({ settings: threeSlides });
      expect(dot(1)).toHaveAttribute('aria-current', 'true');
      expect(dot(2)).not.toHaveAttribute('aria-current');

      fireEvent.click(dot(3));
      expect(showing()).toBe('3 of 3');
      expect(dot(3)).toHaveAttribute('aria-current', 'true');
      expect(dot(1)).not.toHaveAttribute('aria-current');

      // The dots follow when it moves by itself
      wait(SLIDE_MS);
      expect(dot(1)).toHaveAttribute('aria-current', 'true');
    });

    it('starts the 3 seconds over after a change by hand', () => {
      renderNews({ settings: threeSlides });

      wait(2000);
      fireEvent.click(button('Next slide'));
      expect(showing()).toBe('2 of 3');

      // Without the fresh start it would move on 1 second after the click
      wait(2000);
      expect(showing()).toBe('2 of 3');
      wait(1000);
      expect(showing()).toBe('3 of 3');
    });

    it('starts the 3 seconds over after a click on the dot of the slide that is showing', () => {
      renderNews({ settings: threeSlides });

      wait(2000);
      fireEvent.click(dot(1));
      wait(2000);
      expect(showing()).toBe('1 of 3');
      wait(1000);
      expect(showing()).toBe('2 of 3');
    });

    it('a swipe to the left goes on, a swipe to the right goes back', () => {
      renderNews({ settings: threeSlides });

      swipe(300, 180);
      expect(showing()).toBe('2 of 3');
      swipe(100, 220);
      expect(showing()).toBe('1 of 3');
    });

    it('a tap, a short drag and a scroll up or down are not a swipe', () => {
      renderNews({ settings: threeSlides });

      swipe(300, 300);
      swipe(300, 275);
      // Mostly up and down: the visitor is scrolling the page
      swipe(300, 240, 200, 420);
      expect(showing()).toBe('1 of 3');
    });

    it('the arrow keys change the slide while a control of the slider is selected', () => {
      renderNews({ settings: threeSlides });
      act(() => button('Previous slide').focus());

      fireEvent.keyDown(button('Previous slide'), { key: 'ArrowRight' });
      expect(showing()).toBe('2 of 3');
      fireEvent.keyDown(button('Previous slide'), { key: 'ArrowLeft' });
      expect(showing()).toBe('1 of 3');
      fireEvent.keyDown(button('Previous slide'), { key: 'ArrowLeft' });
      expect(showing()).toBe('3 of 3');
    });

    it('on a dot, the arrow keys take the selection along to the dot of the new slide', () => {
      renderNews({ settings: threeSlides });
      act(() => dot(1).focus());

      fireEvent.keyDown(dot(1), { key: 'ArrowRight' });
      expect(showing()).toBe('2 of 3');
      expect(dot(2)).toHaveFocus();

      fireEvent.keyDown(dot(2), { key: 'ArrowLeft' });
      expect(dot(1)).toHaveFocus();
    });

    it('the arrow keys also work with nothing selected, while the slider is on the screen', () => {
      renderNews({ settings: threeSlides });
      slider().getBoundingClientRect = () => ({ top: 150, bottom: 650 });

      fireEvent.keyDown(document.body, { key: 'ArrowRight' });
      expect(showing()).toBe('2 of 3');

      // Scrolled away: the keys are left alone
      slider().getBoundingClientRect = () => ({ top: -900, bottom: -400 });
      fireEvent.keyDown(document.body, { key: 'ArrowRight' });
      expect(showing()).toBe('2 of 3');
    });

    it('leaves the arrow keys alone while the visitor types in a field elsewhere', () => {
      const { container } = renderNews({ settings: threeSlides });
      slider().getBoundingClientRect = () => ({ top: 150, bottom: 650 });
      const field = document.createElement('input');
      container.appendChild(field);
      act(() => field.focus());

      fireEvent.keyDown(field, { key: 'ArrowRight' });
      fireEvent.keyDown(field, { key: 'ArrowLeft' });
      expect(showing()).toBe('1 of 3');
    });

    it('leaves key combinations alone, such as Alt with an arrow for "back"', () => {
      renderNews({ settings: threeSlides });
      act(() => button('Next slide').focus());

      fireEvent.keyDown(button('Next slide'), { key: 'ArrowRight', altKey: true });
      fireEvent.keyDown(button('Next slide'), { key: 'ArrowRight', metaKey: true });
      expect(showing()).toBe('1 of 3');
    });
  });

  describe('slides that are not showing', () => {
    it('are out of reach for the keyboard and screen readers', () => {
      renderNews({ settings: threeSlides });
      const [first, second, third] = allSlides();

      expect(first).not.toHaveAttribute('aria-hidden');
      expect(first).not.toHaveAttribute('inert');
      [second, third].forEach(slide => {
        expect(slide).toHaveAttribute('aria-hidden', 'true');
        expect(slide).toHaveAttribute('inert');
      });

      fireEvent.click(button('Next slide'));
      expect(first).toHaveAttribute('aria-hidden', 'true');
      expect(first).toHaveAttribute('inert');
      expect(second).not.toHaveAttribute('aria-hidden');
      expect(second).not.toHaveAttribute('inert');
    });

    it('the slide that comes in and the one that goes out are marked, by direction', () => {
      renderNews({ settings: threeSlides });
      const [first, second] = allSlides();
      const track = first.parentElement;
      // Nothing slides when the page opens
      expect(first).toHaveClass('active');
      expect(first).not.toHaveClass('entering');

      fireEvent.click(button('Next slide'));
      expect(track).toHaveClass('fromRight');
      expect(second).toHaveClass('active', 'entering');
      expect(first).toHaveClass('leaving');

      fireEvent.click(button('Previous slide'));
      expect(track).toHaveClass('fromLeft');
      expect(first).toHaveClass('active', 'entering');
      expect(second).toHaveClass('leaving');
    });
  });

  describe('slides from Console (the blocks of the section with the ID "news")', () => {
    it('shows each block as one slide: picture, title, text and button', () => {
      renderNews({ blocks: consoleBlocks });
      const [drop, guide] = laterSlides();
      expect(allSlides()).toHaveLength(3);
      fireEvent.click(button('Next slide'));

      expect(within(drop).getByRole('heading', { level: 2 })).toHaveTextContent('Friday drop.');
      expect(within(drop).getByText('Fifty new listings at noon.')).toBeInTheDocument();
      expect(within(drop).getByRole('link', { name: 'See the drop' })).toHaveAttribute(
        'href',
        '/s'
      );
      const picture = within(drop).getByRole('img', { name: 'A shelf of boxed figures' });
      expect(picture.getAttribute('srcset')).toBe(
        'https://example.com/shelf-800.jpg 800w, https://example.com/shelf-2400.jpg 2400w'
      );
      expect(picture).toHaveAttribute('sizes', '100vw');
      // The first slide has no picture, so this one can wait
      expect(picture).toHaveAttribute('loading', 'lazy');

      expect(within(guide).getByText('Ship it safe.')).toBeInTheDocument();
      expect(within(guide).getByText('Bubble wrap is your friend.')).toBeInTheDocument();
      expect(within(guide).getByRole('link', { hidden: true })).toHaveAttribute(
        'href',
        'https://example.com/packing'
      );
      // The starter slides are gone
      expect(screen.queryByText('The CapeSwap Guarantee.')).not.toBeInTheDocument();
    });

    it('gives a slide without a picture the CapeSwap look: ink with a yellow dot pattern', () => {
      renderNews({ blocks: consoleBlocks });
      const [drop, guide] = laterSlides();

      expect(drop).toHaveClass('withPicture');
      expect(guide).toHaveClass('ink');
      expect(within(guide).queryByRole('img', { hidden: true })).not.toBeInTheDocument();
    });

    it('treats a picture as decoration when Console has no description for it', () => {
      const blocks = [
        consoleBlock('a', {
          media: consolePicture(undefined),
          title: { fieldType: 'heading3', content: 'One.' },
        }),
      ];
      renderNews({ blocks });

      expect(slider().querySelector('img')).toHaveAttribute('alt', '');
    });

    it('loads only the first picture right away', () => {
      const blocks = [
        consoleBlock('a', {
          media: consolePicture('First'),
          title: { fieldType: 'heading3', content: 'One.' },
        }),
        consoleBlock('b', {
          media: consolePicture('Second'),
          title: { fieldType: 'heading3', content: 'Two.' },
        }),
      ];
      // Without the first slide (what CapeSwap is), which has no picture
      const settings = { secondsPerSlide: 3, starterSlides: [] };
      renderNews({ blocks, settings, options: { fetchPriority: 'high' } });
      const [first, second] = [...slider().querySelectorAll('img')];

      expect(first).toHaveAttribute('loading', 'eager');
      expect(first).toHaveAttribute('fetchpriority', 'high');
      expect(second).toHaveAttribute('loading', 'lazy');
      expect(second).not.toHaveAttribute('fetchpriority');
    });

    it('shows the grand opening slide for a block with the Block ID "grand-opening"', () => {
      const blocks = [
        consoleBlock('grand-opening', {
          title: { fieldType: 'heading3', content: 'Words from Console that are not used' },
        }),
        consoleBlocks[1],
      ];
      renderNews({ blocks });

      expect(screen.getByText('10% off your first order.')).toBeInTheDocument();
      expect(screen.getByText('Use code GRANDOPENING at checkout.')).toBeInTheDocument();
      expect(screen.queryByText('Words from Console that are not used')).not.toBeInTheDocument();
    });

    it('drops that block when the offer is over', () => {
      const blocks = [consoleBlock('grand-opening', {}), consoleBlocks[1]];
      renderNews({ blocks, showOffer: false });

      expect(laterSlides()).toHaveLength(1);
      expect(screen.getByText('Packing guide.')).toBeInTheDocument();
    });

    it('with one slide there is nothing to change: no arrows, no dots, no pause button', () => {
      const settings = { secondsPerSlide: 3, starterSlides: [threeSlides.starterSlides[1]] };
      renderNews({ settings });

      expect(allSlides()).toHaveLength(1);
      expect(within(slider()).queryAllByRole('button')).toHaveLength(0);
      wait(SLIDE_MS * 3);
      expect(showing()).toBe('1 of 1');
    });

    it('falls back to the starter slides when no block can be a slide', () => {
      const blocks = [
        consoleBlock('empty', {}),
        consoleBlock('only-text', { text: { fieldType: 'markdown', content: 'No title.' } }),
      ];
      renderNews({ blocks });

      expect(laterSlides()).toHaveLength(2);
      expect(screen.getByText('The CapeSwap Guarantee.')).toBeInTheDocument();
      expect(screen.queryByText('No title.')).not.toBeInTheDocument();
    });
  });

  it('draws nothing when there is no slide at all', () => {
    renderNews({ settings: { starterSlides: [] } });

    expect(screen.queryByRole('region', { name: 'CapeSwap news' })).not.toBeInTheDocument();
  });

  it('has the section ID on it, and says it is a carousel', () => {
    renderNews();

    expect(slider()).toHaveAttribute('id', 'news');
    expect(slider()).toHaveAttribute('aria-roledescription', 'carousel');
  });

  it('stops its timer when it is taken off the page', () => {
    const { unmount } = renderNews();

    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('getConsoleSlides()', () => {
  it('makes one slide for each block that has a title or a picture', () => {
    const slides = getConsoleSlides([
      ...consoleBlocks,
      consoleBlock('empty', {}),
      consoleBlock('picture-only', { media: consolePicture('Just a picture') }),
    ]);

    expect(slides.map(slide => slide.key)).toEqual(['drop_0', 'guide_1', 'picture-only_3']);
    expect(slides[0].title).toBe('Friday drop.');
    expect(slides[0].button).toEqual({ label: 'See the drop', href: '/s' });
    expect(slides[0].picture.alt).toBe('A shelf of boxed figures');
    expect(slides[1].picture).toBeNull();
    expect(slides[2].title).toBe('');
    expect(slides[2].button).toBeNull();
  });

  it('leaves the button out when it has no address', () => {
    const [slide] = getConsoleSlides([
      consoleBlock('a', {
        title: { fieldType: 'heading3', content: 'One.' },
        callToAction: { fieldType: 'none' },
      }),
    ]);

    expect(slide.button).toBeNull();
  });

  it('does not use a video as a background', () => {
    const [slide] = getConsoleSlides([
      consoleBlock('a', {
        title: { fieldType: 'heading3', content: 'One.' },
        media: { fieldType: 'youtube', youtubeVideoId: 'abc', aspectRatio: '16/9' },
      }),
    ]);

    expect(slide.picture).toBeNull();
  });

  it('marks the block with the Block ID "grand-opening" as the offer slide', () => {
    expect(getConsoleSlides([consoleBlock('grand-opening', {})])).toEqual([
      { key: 'grand-opening_0', offer: true },
    ]);
  });

  it('copes with no blocks', () => {
    expect(getConsoleSlides(undefined)).toEqual([]);
    expect(getConsoleSlides(null)).toEqual([]);
    expect(getConsoleSlides([])).toEqual([]);
  });
});
