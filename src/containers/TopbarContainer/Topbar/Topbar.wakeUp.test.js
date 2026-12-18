import React, { act } from 'react';
import '@testing-library/jest-dom';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { useHistory, useLocation } from 'react-router-dom';

import configureStore from '../../../store';
import { createCurrentUser } from '../../../util/testData';
import { TestProvider } from '../../../util/testHelpers';

import Topbar from './Topbar';

// The top bar asks the site which AI features are on; in tests they are all off, with no request
jest.mock('../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../util/capeswapAi'),
  useAiFeatures: () => ({}),
}));

// The phone menu button, and the red dot on it that says some orders need attention
const MENU_BUTTON_ID = 'mobileMenuButton';
const redDotOn = container => {
  const button = container.querySelector(`#${MENU_BUTTON_ID}`);
  return !!button && [...button.children].some(el => /notificationDot/.test(el.className));
};

describe('Topbar: when the page wakes up in the browser', () => {
  const member = createCurrentUser('member-1');
  const defaults = configureStore({ initialState: {} }).getState();

  // What the server works out and hands to the browser: nobody signed in
  const serverState = defaults;
  // Before its first draw the browser asks who is signed in (src/index.js). It also asks for
  // the counts of orders and sales that need attention without waiting for them, so they can
  // already be in when the browser draws the page for the first time.
  const signedIn = ({ orders = 0, sales = 0 } = {}) => ({
    ...defaults,
    auth: { ...defaults.auth, isAuthenticated: true, authInfoLoaded: true },
    user: {
      ...defaults.user,
      currentUser: member,
      currentUserOrderNotificationCount: orders,
      currentUserSaleNotificationCount: sales,
    },
  });

  // The "who is signed in" request failed (a shaky connection, or Sharetribe answering "too many
  // requests"): the browser knows a member is signed in, but has no account details, and the
  // top bar is told to show its "check your network connection" message.
  const signedInButAccountNotLoaded = {
    ...defaults,
    auth: { ...defaults.auth, isAuthenticated: true, authInfoLoaded: true },
  };

  // The top bar with what TopbarContainer gives it from the state
  const Bar = ({ state, networkError = false }) => {
    const history = useHistory();
    const location = useLocation();
    const { isAuthenticated, isLoggedInAs, authScopes } = state.auth;
    const {
      currentUser,
      currentUserHasListings,
      currentUserHasOrders,
      currentUserOrderNotificationCount = 0,
      currentUserSaleNotificationCount = 0,
    } = state.user;
    return (
      <Topbar
        authInProgress={false}
        isAuthenticated={isAuthenticated}
        isLoggedInAs={isLoggedInAs}
        authScopes={authScopes}
        currentUser={currentUser}
        currentUserHasListings={currentUserHasListings}
        currentUserHasOrders={currentUserHasOrders}
        notificationCount={currentUserOrderNotificationCount + currentUserSaleNotificationCount}
        history={history}
        location={location}
        onLogout={() => Promise.resolve()}
        onManageDisableScrolling={() => {}}
        onResendVerificationEmail={() => {}}
        sendVerificationEmailInProgress={false}
        sendVerificationEmailError={null}
        showGenericError={networkError}
      />
    );
  };
  const page = (state, { networkError = false } = {}) => (
    <TestProvider initialState={state}>
      <Bar state={state} networkError={networkError} />
    </TestProvider>
  );
  const drawn = (state, options) => renderToString(page(state, options));
  const networkMessage = container => container.querySelector('[role="alert"]');

  // Here the server's draw is made where a browser window exists, so React warns that layout
  // effects do nothing on the server (the test set-up's own wrappers have some, and so has the
  // dot's wait, which on the real server is a plain effect). That says nothing about the top
  // bar, so it is kept out of the test output. Anything else React complains about is kept,
  // and every test here expects none.
  let complaints;
  let consoleError;
  beforeEach(() => {
    window.localStorage.clear();
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  // The browser takes over the top bar the server drew
  const wakeUp = async (browserState, options) => {
    const container = document.createElement('div');
    container.innerHTML = drawn(serverState);
    document.body.appendChild(container);
    const serverButton = container.querySelector(`#${MENU_BUTTON_ID}`);
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page(browserState, options), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });
    const close = () => {
      act(() => root.unmount());
      container.remove();
    };
    return { container, serverButton, recoverableErrors, close };
  };

  it('the server draws the menu button without the red dot', () => {
    const container = document.createElement('div');
    container.innerHTML = drawn(serverState);
    expect(container.querySelector(`#${MENU_BUTTON_ID}`)).not.toBeNull();
    expect(redDotOn(container)).toBe(false);
    expect(complaints).toEqual([]);
  });

  it('first draws the top bar for a member with orders that need attention as the server did', () => {
    const onServer = drawn(serverState);
    expect(drawn(signedIn({ orders: 2 }))).toEqual(onServer);
    expect(drawn(signedIn({ sales: 1 }))).toEqual(onServer);
    expect(complaints).toEqual([]);
  });

  it('keeps the server’s top bar for a member with orders that need attention, then shows the dot', async () => {
    const view = await wakeUp(signedIn({ orders: 2, sales: 1 }));
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very button the server drew is still there: nothing was drawn again
    expect(view.container.querySelector(`#${MENU_BUTTON_ID}`)).toBe(view.serverButton);
    // The member's red dot took its place on it
    expect(redDotOn(view.container)).toBe(true);
    view.close();
  });

  it('keeps the server’s top bar for a member with nothing that needs attention, with no dot', async () => {
    const view = await wakeUp(signedIn());
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    expect(view.container.querySelector(`#${MENU_BUTTON_ID}`)).toBe(view.serverButton);
    expect(redDotOn(view.container)).toBe(false);
    view.close();
  });

  it('first draws the top bar as the server did when the account request has already failed', () => {
    const onServer = drawn(serverState);
    expect(drawn(signedInButAccountNotLoaded, { networkError: true })).toEqual(onServer);
    expect(complaints).toEqual([]);
  });

  it('keeps the server’s top bar when the account request has failed, then shows the network message', async () => {
    const view = await wakeUp(signedInButAccountNotLoaded, { networkError: true });
    expect(view.recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very button the server drew is still there: nothing was drawn again
    expect(view.container.querySelector(`#${MENU_BUTTON_ID}`)).toBe(view.serverButton);
    // The message came in on the next draw
    expect(networkMessage(view.container)).not.toBeNull();
    // (tests show a text's key in place of its words)
    expect(networkMessage(view.container)).toHaveTextContent('Topbar.genericError');
    view.close();
  });

  it('shows no network message when nothing failed', async () => {
    const view = await wakeUp(signedIn());
    expect(networkMessage(view.container)).toBeNull();
    view.close();
  });

  it('opened from another page, shows the red dot from the very first paint', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    // Outside the test tools' "act", so the top bar is looked at the moment React has put it
    // there, which is what the browser paints first. No later redraw has run yet.
    const actEnvironment = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const root = createRoot(container);
      flushSync(() => root.render(page(signedIn({ orders: 1 }))));
      expect(redDotOn(container)).toBe(true);
      flushSync(() => root.unmount());
    } finally {
      global.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
      container.remove();
    }
    expect(complaints).toEqual([]);
  });
});
