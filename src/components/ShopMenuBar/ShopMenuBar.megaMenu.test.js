import React from 'react';
import '@testing-library/jest-dom';
import { useLocation } from 'react-router-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { loadMegaMenuPhoto, peekMegaMenuPhoto } from '../MegaMenu/megaMenuPhoto';
import { consoleBarLinks } from '../../util/capeswapMegaMenu.consoleCopy';
import { clearSearchCounts } from '../../util/capeswapSearchCounts';

import ShopMenuBar from './ShopMenuBar';

// The promo photo is asked for through this module; here it answers "no listing yet"
jest.mock('../MegaMenu/megaMenuPhoto', () => ({
  loadMegaMenuPhoto: jest.fn(),
  peekMegaMenuPhoto: jest.fn(),
}));

const { screen, fireEvent, act, waitFor } = testingLibrary;

// The test browser has no pointer events: this stand-in carries the pointer type (mouse, touch)
if (typeof window.PointerEvent === 'undefined') {
  window.PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerType = init.pointerType || '';
    }
  };
}

const customLinks = [
  { group: 'primary', type: 'internal', text: 'Comics', href: '/s?pub_categoryLevel1=comics' },
  { group: 'primary', type: 'internal', text: 'Statues', href: '/s?pub_categoryLevel1=statues' },
  { group: 'primary', type: 'internal', text: 'About', href: '/p/about' },
];
const config = { ...getHostedConfiguration(), topbar: { customLinks } };

// In tests every text is shown as its own key
const COMICS_PANEL_LINK = 'HeroDrop.megaMenu.comics.top.keyIssues';
const STATUES_PANEL_LINK = 'HeroDrop.megaMenu.statues.top.busts';

const mouse = { pointerType: 'mouse' };
// React reads "enter" and "leave" from the browser's "over" and "out"
const hover = (el, from = document.body) =>
  fireEvent.pointerOver(el, { ...mouse, relatedTarget: from });
const unhover = (el, to = document.body) => {
  fireEvent.pointerOut(el, { ...mouse, relatedTarget: to });
};

// The page the test is on
const Address = () => {
  const location = useLocation();
  return <output data-testid="address">{`${location.pathname}${location.search}`}</output>;
};

const renderBar = () =>
  render(
    <>
      <ShopMenuBar showGuaranteeStrip={false} />
      <Address />
    </>,
    { config }
  );
const barLink = name => screen.getByRole('link', { name });
// The keyboard button right after a bar item's link (its name is a text key in tests)
const barToggle = name => {
  const next = barLink(name).nextElementSibling;
  return next?.tagName === 'BUTTON' ? next : null;
};

describe('ShopMenuBar menus', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    loadMegaMenuPhoto.mockImplementation(() => () => Promise.resolve(null));
    peekMegaMenuPhoto.mockImplementation(() => ({ done: false, listing: null }));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('draws no panel and asks for nothing until a menu opens', () => {
    renderBar();
    expect(barToggle('Comics')).toHaveAttribute('aria-expanded', 'false');
    expect(barToggle('Comics')).not.toHaveAttribute('aria-controls');
    // Enter on the link goes to the page, so the link does not claim to open anything
    expect(barLink('Comics')).not.toHaveAttribute('aria-expanded');
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
    expect(loadMegaMenuPhoto).not.toHaveBeenCalled();
    // A link without a menu stays as it was, with no button after it
    expect(barLink('About')).not.toHaveAttribute('aria-expanded');
    expect(barToggle('About')).toBeNull();
  });

  it('opens after the mouse rests on an item, and closes after it leaves', () => {
    renderBar();
    hover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(100));
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();

    act(() => jest.advanceTimersByTime(30));
    expect(screen.getByText(COMICS_PANEL_LINK)).toBeInTheDocument();
    const link = barLink('Comics');
    const toggle = barToggle('Comics');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(toggle.getAttribute('aria-controls'))).toContainElement(
      screen.getByText(COMICS_PANEL_LINK)
    );
    expect(link).toHaveClass('linkOpen');
    expect(loadMegaMenuPhoto).toHaveBeenCalledTimes(1);

    unhover(link);
    act(() => jest.advanceTimersByTime(150));
    expect(screen.getByText(COMICS_PANEL_LINK)).toBeInTheDocument();
    act(() => jest.advanceTimersByTime(60));
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('a quick pass over an item opens nothing', () => {
    renderBar();
    hover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(60));
    unhover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(500));
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('stays open while the mouse moves into the panel', () => {
    renderBar();
    hover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(130));
    const panelLink = screen.getByText(COMICS_PANEL_LINK);
    // From the bar item down into its panel: both are inside the item's <li>
    fireEvent.pointerOut(barLink('Comics'), { ...mouse, relatedTarget: panelLink });
    fireEvent.pointerOver(panelLink, { ...mouse, relatedTarget: barLink('Comics') });
    act(() => jest.advanceTimersByTime(1000));
    expect(screen.getByText(COMICS_PANEL_LINK)).toBeInTheDocument();
  });

  it('moving to another item switches menus at once', () => {
    renderBar();
    hover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(130));

    fireEvent.pointerOut(barLink('Comics'), { ...mouse, relatedTarget: barLink('Statues') });
    fireEvent.pointerOver(barLink('Statues'), { ...mouse, relatedTarget: barLink('Comics') });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
    expect(screen.getByText(STATUES_PANEL_LINK)).toBeInTheDocument();
    expect(barToggle('Comics')).toHaveAttribute('aria-expanded', 'false');
    expect(barToggle('Statues')).toHaveAttribute('aria-expanded', 'true');
  });

  it('keyboard: Down opens and moves to the first link, Esc closes and goes back', () => {
    renderBar();
    const link = barLink('Comics');
    link.focus();
    fireEvent.keyDown(link, { key: 'ArrowDown' });
    expect(screen.getByText(COMICS_PANEL_LINK)).toHaveFocus();

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
    expect(link).toHaveFocus();
  });

  it('keyboard: tabbing out of the panel closes it', () => {
    renderBar();
    const link = barLink('Comics');
    link.focus();
    fireEvent.keyDown(link, { key: 'ArrowDown' });
    const panelLink = screen.getByText(COMICS_PANEL_LINK);
    fireEvent.blur(panelLink, { relatedTarget: barLink('Statues') });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('keyboard: Tab alone reaches the links, through the button after the item', () => {
    renderBar();
    const toggle = barToggle('Comics');
    // Tab order: the link, then its button, then (once open) the menu's links
    expect(barLink('Comics').compareDocumentPosition(toggle)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    toggle.focus();
    fireEvent.click(toggle);
    const panelLink = screen.getByText(COMICS_PANEL_LINK);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveFocus();
    expect(toggle.compareDocumentPosition(panelLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    // Moving into the menu keeps it open
    fireEvent.blur(toggle, { relatedTarget: panelLink });
    panelLink.focus();
    expect(screen.getByText(COMICS_PANEL_LINK)).toBeInTheDocument();

    // The button closes it again
    fireEvent.click(toggle);
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('keyboard: Esc in a menu opened with the button goes back to the button', () => {
    renderBar();
    const toggle = barToggle('Comics');
    toggle.focus();
    fireEvent.click(toggle);
    screen.getByText(COMICS_PANEL_LINK).focus();

    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('keyboard: Down on the button opens the menu and moves to its first link', () => {
    renderBar();
    const toggle = barToggle('Statues');
    toggle.focus();
    fireEvent.keyDown(toggle, { key: 'ArrowDown' });
    const panel = document.getElementById(toggle.getAttribute('aria-controls'));
    expect(panel).toContainElement(screen.getByText(STATUES_PANEL_LINK));
    expect(panel.querySelector('a[href]')).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(toggle).toHaveFocus();
  });

  it('keyboard: tabbing on from the button to the next item closes the menu', () => {
    renderBar();
    const toggle = barToggle('Comics');
    toggle.focus();
    fireEvent.click(toggle);
    fireEvent.blur(toggle, { relatedTarget: barLink('Statues') });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('touch: the first tap opens the menu instead of leaving the page', () => {
    renderBar();
    const link = barLink('Comics');
    fireEvent.pointerDown(link, { pointerType: 'touch' });
    fireEvent.click(link);
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/);
    expect(screen.getByText(COMICS_PANEL_LINK)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HeroDrop.megaMenu.comics.shopAll/ })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics'
    );

    // A tap outside closes it
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('a mouse click still goes to the page', () => {
    renderBar();
    const link = barLink('Comics');
    fireEvent.pointerDown(link, mouse);
    fireEvent.click(link);
    expect(screen.getByTestId('address')).toHaveTextContent('/s?pub_categoryLevel1=comics');
    expect(screen.queryByText(COMICS_PANEL_LINK)).not.toBeInTheDocument();
  });

  it('shows the emoji card when the category has no listing with a photo', async () => {
    renderBar();
    hover(barLink('Comics'));
    act(() => jest.advanceTimersByTime(130));
    jest.useRealTimers();
    await waitFor(() => expect(screen.getByText('📚')).toBeInTheDocument());
  });
});

describe('ShopMenuBar menus with the live shop bar', () => {
  const liveConfig = {
    ...getHostedConfiguration(),
    topbar: {
      customLinks: consoleBarLinks.map(l => ({ group: 'primary', type: 'internal', ...l })),
    },
  };
  // Any search the page asks the site to count finds nothing: an empty marketplace
  const realFetch = window.fetch;

  beforeEach(() => {
    jest.useFakeTimers();
    clearSearchCounts();
    window.sessionStorage.clear();
    loadMegaMenuPhoto.mockImplementation(() => () => Promise.resolve(null));
    peekMegaMenuPhoto.mockImplementation(() => ({ done: false, listing: null }));
    window.fetch = jest.fn((url, options) => {
      const items = JSON.parse(options?.body || '{}').items || [];
      const counts = Object.fromEntries(items.map(item => [item.id, 0]));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, counts }) });
    });
  });
  afterEach(() => {
    window.fetch = realFetch;
    jest.useRealTimers();
  });

  it('opens a menu with links for each of the 12 items, even when nothing is listed', async () => {
    render(<ShopMenuBar showGuaranteeStrip={false} />, { config: liveConfig });
    // Long enough for any count of the menu links to come back
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(30000);
      });
    }

    const counts = consoleBarLinks.map(({ text }) => {
      const link = barLink(text);
      link.focus();
      fireEvent.keyDown(link, { key: 'ArrowDown' });
      const panel = document.getElementById(barToggle(text).getAttribute('aria-controls'));
      // The links under the headings and the universe tiles; not "Shop all", the promo button
      // or "All universes"
      const count = panel
        ? [...panel.querySelectorAll('a.link, a.tile')].filter(a => !a.matches('.tileAll')).length
        : 0;
      fireEvent.keyDown(document.activeElement, { key: 'Escape' });
      return [text, count];
    });

    expect(counts.filter(([, count]) => count === 0).map(([text]) => text)).toEqual([]);
    counts.forEach(([text, count]) => expect([text, count >= 8]).toEqual([text, true]));
  });
});
