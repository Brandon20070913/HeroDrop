import React from 'react';
import '@testing-library/jest-dom';
import { useLocation } from 'react-router-dom';

import configHeroDrop from '../../../../config/configHeroDrop';
import configMegaMenu from '../../../../config/configMegaMenu';
import { mergeConfig } from '../../../../config/mergeConfig';
import { createCurrentUser, fakeIntl } from '../../../../util/testData';
import {
  getDefaultConfiguration,
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';

import TopbarDesktop from './TopbarDesktop';

const { screen, fireEvent, act, userEvent } = testingLibrary;

// The test browser has no pointer events: this stand-in carries the pointer type (mouse, touch)
if (typeof window.PointerEvent === 'undefined') {
  window.PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerType = init.pointerType || '';
    }
  };
}

const OPEN_DELAY = configMegaMenu.openDelayMs;
const CLOSE_DELAY = configMegaMenu.closeDelayMs;

// In tests every text is shown as its own key
const YOUR_PROFILE = 'HeroDrop.topbar.yourProfile';
const VIEW_PROFILE = 'HeroDrop.topbar.viewProfile';
const OLD_MENU_LABEL = 'TopbarDesktop.screenreader.profileMenu';

const mouse = { pointerType: 'mouse' };
const touch = { pointerType: 'touch' };
// React reads "enter" and "leave" from the browser's "over" and "out"
const hover = (el, from = document.body) =>
  fireEvent.pointerOver(el, { ...mouse, relatedTarget: from });
const unhover = (el, to = document.body) =>
  fireEvent.pointerOut(el, { ...mouse, relatedTarget: to });
const wait = ms => act(() => jest.advanceTimersByTime(ms));

// The page the test is on
const Address = () => {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
};
const address = () => screen.getByTestId('address').textContent;

const config = mergeConfig(getHostedConfiguration(), getDefaultConfiguration());
const user = createCurrentUser('member-1');

const renderTopbar = (props = {}) =>
  render(
    <>
      <TopbarDesktop
        config={config}
        currentUser={user}
        currentPage="LandingPage"
        isAuthenticated={true}
        notificationCount={0}
        intl={fakeIntl}
        onLogout={() => {}}
        onSearchSubmit={() => {}}
        showSearchForm={false}
        showCreateListingsLink={true}
        inboxTab="orders"
        {...props}
      />
      <Address />
    </>,
    { config }
  );

const avatarLink = () => screen.getByRole('link', { name: YOUR_PROFILE });
// The menu's box: drawn all the time, shown only while it is open
const menuBox = () => screen.getByRole('menu').parentElement;
const menuIsOpen = () => menuBox().classList.contains('isOpen');

describe('TopbarDesktop avatar menu (opens on hover)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('the avatar is a link to the member’s own profile, with no name tooltip', () => {
    renderTopbar();
    const link = avatarLink();
    expect(link).toHaveAttribute('href', '/u/member-1');
    expect(link).toHaveAttribute('aria-haspopup', 'true');
    expect(link).toHaveAttribute('aria-expanded', 'false');
    expect(link.querySelector('[title]')).toBeNull();
    // Closed on page load
    expect(menuIsOpen()).toBe(false);
    wait(1000);
    expect(menuIsOpen()).toBe(false);
  });

  it('a click on the avatar goes to the member’s own profile', () => {
    renderTopbar();
    const link = avatarLink();
    hover(link);
    wait(OPEN_DELAY + 10);
    expect(menuIsOpen()).toBe(true);

    fireEvent.pointerDown(link, mouse);
    fireEvent.click(link);
    expect(address()).toBe('/u/member-1');
    // Not left open on the profile
    expect(menuIsOpen()).toBe(false);
    expect(avatarLink()).toHaveAttribute('aria-expanded', 'false');
    unhover(avatarLink());
  });

  it('after a click it stays closed until the mouse leaves the avatar, also on the next page', () => {
    renderTopbar();
    const spot = { clientX: 20, clientY: 30 };
    hover(avatarLink());
    wait(OPEN_DELAY + 10);
    fireEvent.pointerDown(avatarLink(), { ...mouse, ...spot });
    fireEvent.click(avatarLink(), spot);
    expect(address()).toBe('/u/member-1');

    // The profile page draws a new top bar under the mouse, which has not moved: the browser
    // reports it as entering the avatar again
    fireEvent.pointerOver(avatarLink(), { ...mouse, ...spot, relatedTarget: document.body });
    wait(1000);
    expect(menuIsOpen()).toBe(false);

    // Out and back in: the menu opens again
    unhover(avatarLink());
    fireEvent.pointerOver(avatarLink(), {
      ...mouse,
      clientX: 25,
      clientY: 32,
      relatedTarget: document.body,
    });
    wait(OPEN_DELAY + 10);
    expect(menuIsOpen()).toBe(true);
  });

  it('a member waiting for approval goes to their profile’s own address', () => {
    renderTopbar({ currentUser: createCurrentUser('member-2', { state: 'pendingApproval' }) });
    expect(avatarLink()).toHaveAttribute('href', '/u/member-2/pending-approval');
  });

  it('does nothing while the member’s data is still loading', () => {
    renderTopbar({ currentUser: null });
    expect(screen.queryByRole('link', { name: YOUR_PROFILE })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens when the mouse rests on the avatar, and closes a moment after it leaves', () => {
    renderTopbar();
    const link = avatarLink();
    hover(link);
    wait(OPEN_DELAY + 10);
    expect(menuIsOpen()).toBe(true);
    expect(avatarLink()).toHaveAttribute('aria-expanded', 'true');

    unhover(link);
    wait(CLOSE_DELAY - 50);
    expect(menuIsOpen()).toBe(true);
    wait(60);
    expect(menuIsOpen()).toBe(false);
    expect(avatarLink()).toHaveAttribute('aria-expanded', 'false');
  });

  it('stays open while the mouse moves from the avatar down into the menu', () => {
    renderTopbar();
    const link = avatarLink();
    hover(link);
    wait(OPEN_DELAY + 10);
    const viewProfile = screen.getByText(VIEW_PROFILE);
    fireEvent.pointerOut(link, { ...mouse, relatedTarget: viewProfile });
    fireEvent.pointerOver(viewProfile, { ...mouse, relatedTarget: link });
    wait(1000);
    expect(menuIsOpen()).toBe(true);
  });

  it('"View profile" is the first item and goes to the same profile', () => {
    renderTopbar();
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveTextContent(VIEW_PROFILE);
    expect(screen.getByText(VIEW_PROFILE).closest('a')).toHaveAttribute('href', '/u/member-1');
    expect(items[1]).toHaveTextContent('HeroDrop.favorites.link');
  });

  it('closes when a menu item is clicked, also the item of the page already open', () => {
    renderTopbar();
    hover(avatarLink());
    wait(OPEN_DELAY + 10);
    fireEvent.click(screen.getByText('HeroDrop.favorites.link'));
    expect(menuIsOpen()).toBe(false);
    expect(address()).toBe('/favorites');

    // On /favorites, "Favorites" again: the address does not change, the menu still closes
    hover(avatarLink());
    wait(OPEN_DELAY + 10);
    expect(menuIsOpen()).toBe(true);
    fireEvent.click(screen.getByText('HeroDrop.favorites.link'));
    expect(menuIsOpen()).toBe(false);
  });

  it('closes when "Log out" is pressed', () => {
    const onLogout = jest.fn();
    renderTopbar({ onLogout });
    hover(avatarLink());
    wait(OPEN_DELAY + 10);
    fireEvent.click(screen.getByText('TopbarDesktop.logout'));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(menuIsOpen()).toBe(false);
  });

  it('closes on Esc and puts the focus back on the avatar', () => {
    renderTopbar();
    hover(avatarLink());
    wait(OPEN_DELAY + 10);
    const viewProfile = screen.getByText(VIEW_PROFILE).closest('a');
    act(() => viewProfile.focus());
    fireEvent.keyDown(viewProfile, { key: 'Escape' });
    expect(menuIsOpen()).toBe(false);
    expect(avatarLink()).toHaveFocus();
    // Getting the focus back does not open it again
    wait(1000);
    expect(menuIsOpen()).toBe(false);
  });

  it('keyboard: Tab onto the avatar opens the menu, Tab goes on into it', async () => {
    const tabber = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    renderTopbar();
    const link = avatarLink();
    // Start on the element just before the avatar, then Tab
    act(() =>
      screen
        .getByText('TopbarDesktop.inbox')
        .closest('a')
        .focus()
    );
    await tabber.tab();
    expect(link).toHaveFocus();
    expect(menuIsOpen()).toBe(true);

    await tabber.tab();
    expect(screen.getByText(VIEW_PROFILE).closest('a')).toHaveFocus();
    expect(menuIsOpen()).toBe(true);
  });

  it('the hidden menu is placed again when the window gets narrower, so it never sticks out', () => {
    renderTopbar();
    const wrapper = avatarLink().parentElement;
    const box = menuBox();
    let avatarRight = 1180;
    Object.defineProperty(wrapper, 'offsetWidth', { configurable: true, get: () => 44 });
    Object.defineProperty(box, 'offsetWidth', { configurable: true, get: () => 276 });
    wrapper.getBoundingClientRect = () => ({ right: avatarRight });
    const originalWidth = window.innerWidth;

    // Wide: room on the right, the menu starts at the avatar's left edge
    window.innerWidth = 1440;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(box.style.left).toBe('0px');

    // Narrower: no room on the right, the menu ends at the avatar's right edge
    window.innerWidth = 1024;
    avatarRight = 840;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(box.style.right).toBe('0px');
    expect(box.style.left).toBe('');

    window.innerWidth = originalWidth;
  });

  it('touch: the first tap opens the menu without leaving the page, the second follows the link', () => {
    renderTopbar();
    const link = avatarLink();
    // A touch screen sends no hover
    fireEvent.pointerOver(link, { ...touch, relatedTarget: document.body });
    wait(1000);
    expect(menuIsOpen()).toBe(false);

    fireEvent.pointerDown(link, touch);
    fireEvent.click(link);
    expect(menuIsOpen()).toBe(true);
    expect(address()).toBe('/');

    fireEvent.pointerDown(link, touch);
    fireEvent.click(link);
    expect(address()).toBe('/u/member-1');
    expect(menuIsOpen()).toBe(false);
  });
});

describe('TopbarDesktop avatar menu with the switch off (click to open)', () => {
  const original = configHeroDrop.profileMenuOpensOnHover;
  beforeEach(() => {
    configHeroDrop.profileMenuOpensOnHover = false;
  });
  afterEach(() => {
    configHeroDrop.profileMenuOpensOnHover = original;
  });

  it('a click on the avatar opens the menu, as before', () => {
    renderTopbar();
    // The avatar is the old button, not a link to the profile
    expect(screen.queryByRole('link', { name: YOUR_PROFILE })).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: OLD_MENU_LABEL });
    expect(button.querySelector('[title]')).toBeNull();

    // Resting the mouse on it opens nothing
    fireEvent.pointerOver(button, { ...mouse, relatedTarget: document.body });
    expect(menuIsOpen()).toBe(false);

    fireEvent.click(button);
    expect(menuIsOpen()).toBe(true);
    expect(address()).toBe('/');
    // "View profile" is the way to the profile here
    expect(screen.getAllByRole('menuitem')[0]).toHaveTextContent(VIEW_PROFILE);
    expect(screen.getByText(VIEW_PROFILE).closest('a')).toHaveAttribute('href', '/u/member-1');
  });
});

describe('TopbarDesktop signed out', () => {
  it('has no avatar and no account menu', () => {
    renderTopbar({ isAuthenticated: false, currentUser: null });
    expect(screen.queryByRole('link', { name: YOUR_PROFILE })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByText('TopbarDesktop.signup')).toBeInTheDocument();
    expect(screen.getByText('TopbarDesktop.login')).toBeInTheDocument();
  });
});
