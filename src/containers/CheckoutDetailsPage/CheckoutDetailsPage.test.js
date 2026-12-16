import React from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Switch, useLocation } from 'react-router-dom';

import configureStore from '../../store';
import { mergeConfig } from '../../config/mergeConfig';
import { ConfigurationProvider } from '../../context/configurationContext';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';
import { IntlProvider } from '../../util/reactIntl';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createCurrentUser, createListing, createUser } from '../../util/testData';
import {
  getDefaultConfiguration,
  getHostedConfiguration,
  getRouteConfiguration,
  testingLibrary,
} from '../../util/testHelpers';
import { readGuestCart, writeGuestCart } from '../../util/heroDropGuestCart';
import { transactionLineItems } from '../../util/api';
import messages from '../../translations/en.json';

import GuestCartKeeper from '../../components/GuestCartKeeper/GuestCartKeeper';
import { storeData } from '../CheckoutPage/CheckoutPageSessionHelpers';

import CheckoutDetailsPage from './CheckoutDetailsPage';
import { getBuyerUserType, getCheckoutPath, isCheckoutPath } from './CheckoutDetailsPage.helpers';

// A failed sign-up is written to the log. Keep the test output clean.
jest.mock('../../util/log');
// The price estimate comes from the site's own server: a stand-in answers here
jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  transactionLineItems: jest.fn(),
}));

const { render, screen, userEvent, waitFor, within } = testingLibrary;
const { UUID, Money } = sdkTypes;

const SHIELD = '11111111-1111-4111-8111-111111111111';
const HELMET = '22222222-2222-4222-8222-222222222222';
const CHECKOUT_PATH = `/l/blue-shield/${SHIELD}/checkout`;

const shield = createListing(
  SHIELD,
  {
    title: 'Blue shield',
    price: new Money(5500, 'USD'),
    publicData: {
      listingType: 'one-item',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      shippingEnabled: true,
    },
  },
  {
    author: createUser('seller-1', {
      profile: { displayName: 'comicfan', abbreviatedName: 'C' },
    }),
  }
);
const orderData = { quantity: 1, deliveryMethod: 'shipping' };

// The estimate the item page shows: the item and the buyer's fee
const lineItems = [
  {
    code: 'line-item/item',
    unitPrice: new Money(5500, 'USD'),
    quantity: 1,
    lineTotal: new Money(5500, 'USD'),
    reversal: false,
    includeFor: ['customer', 'provider'],
  },
];

const emailTakenError = () => {
  const e = new Error('Conflict');
  e.status = 409;
  e.statusText = 'Conflict';
  e.data = { errors: [{ status: 409, code: 'email-taken', title: 'Email is already taken' }] };
  return e;
};

const wrongPasswordError = () => {
  const e = new Error('Unauthorized');
  e.status = 401;
  e.statusText = 'Unauthorized';
  e.data = { errors: [{ status: 401, code: 'unauthorized' }] };
  return e;
};

// A stand-in for Sharetribe. "account" is what the new account holds once it exists.
const makeSdk = ({
  emailTaken = false,
  wrongPassword = false,
  passwordReset = () => Promise.resolve({}),
} = {}) => {
  const account = { cart: [] };
  const user = () => ({
    id: new UUID('new-buyer'),
    type: 'currentUser',
    attributes: {
      banned: false,
      deleted: false,
      state: 'active',
      email: 'sam@example.com',
      emailVerified: false,
      profile: {
        firstName: 'Sam',
        lastName: 'Fan',
        displayName: 'Sam F',
        abbreviatedName: 'SF',
        publicData: { userType: 'fan' },
        protectedData: {},
        privateData: { cart: account.cart },
      },
    },
  });
  const answer = () => ({ data: { data: user(), included: [] } });
  const empty = () =>
    Promise.resolve({ data: { data: [], included: [], meta: { totalItems: 0, totalPages: 0 } } });
  return {
    account,
    currentUser: {
      create: jest.fn(() => (emailTaken ? Promise.reject(emailTakenError()) : Promise.resolve({}))),
      show: jest.fn(() => Promise.resolve(answer())),
      updateProfile: jest.fn(body => {
        account.cart = body.privateData.cart;
        return Promise.resolve(answer());
      }),
    },
    login: jest.fn(() =>
      wrongPassword ? Promise.reject(wrongPasswordError()) : Promise.resolve({})
    ),
    authInfo: jest.fn(() => Promise.resolve({ isAnonymous: false, scopes: ['user'] })),
    ownListings: { query: jest.fn(empty) },
    transactions: { query: jest.fn(empty) },
    passwordReset: { request: jest.fn(passwordReset) },
  };
};

const getConfig = ({ fanSettings = {}, userFields = [] } = {}) => {
  const merged = mergeConfig(getHostedConfiguration(), getDefaultConfiguration());
  return {
    ...merged,
    user: {
      ...merged.user,
      userTypes: [
        {
          userType: 'fan',
          label: 'Fan',
          roles: { customer: true, provider: true },
          ...fanSettings,
        },
      ],
      userFields,
    },
  };
};

// Shows where the visitor is
const WhereAmI = () => {
  const location = useLocation();
  return (
    <p data-testid="where">
      {location.pathname}
      {location.search}
    </p>
  );
};

const setup = ({
  sdk = makeSdk(),
  signedIn = false,
  inStore = true,
  search = '',
  withKeeper = false,
  from = CHECKOUT_PATH,
  guestSwitch,
  config = getConfig(),
} = {}) => {
  const base = configureStore({}).getState();
  const store = configureStore({
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: signedIn },
      user: { ...base.user, currentUser: signedIn ? createCurrentUser('old-buyer') : null },
      CheckoutPage: inStore
        ? { ...base.CheckoutPage, listing: shield, orderData }
        : base.CheckoutPage,
      // New 12 (2): the guest checkout switch, as the server sends it
      ...(typeof guestSwitch === 'boolean'
        ? { capeswapNew12: { ...base.capeswapNew12, switches: { guestCheckout: guestSwitch } } }
        : {}),
    },
    sdk,
  });
  const routes = getRouteConfiguration();
  const { container } = render(
    <ConfigurationProvider value={config}>
      <RouteConfigurationProvider value={routes}>
        <IntlProvider locale="en" messages={messages} textComponent="span">
          <Provider store={store}>
            <HelmetProvider>
              <MemoryRouter
                initialEntries={[
                  {
                    pathname: '/checkout/your-details',
                    search,
                    state: from ? { from } : undefined,
                  },
                ]}
              >
                <Switch>
                  <Route path="/checkout/your-details" component={CheckoutDetailsPage} />
                  <Route
                    path="/l/:slug/:id/checkout"
                    render={() => <p data-testid="payment">Payment step</p>}
                  />
                </Switch>
                <WhereAmI />
              </MemoryRouter>
              {withKeeper ? <GuestCartKeeper /> : null}
            </HelmetProvider>
          </Provider>
        </IntlProvider>
      </RouteConfigurationProvider>
    </ConfigurationProvider>
  );
  return { store, sdk, container };
};

const fillDetails = async (user, { email = 'sam@example.com', tick = true } = {}) => {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('First name'), 'Sam');
  await user.type(screen.getByLabelText('Last name'), 'Fan');
  await user.type(screen.getByLabelText('Password'), 'superhero1');
  if (tick) {
    await user.click(screen.getByRole('checkbox'));
  }
};

const INTRO =
  'This sets up your free CapeSwap account so you can track your order and get help if something goes wrong.';

describe('CheckoutDetailsPage', () => {
  beforeAll(() => {
    // The simple top bar asks the browser for the screen size. The test browser cannot answer.
    window.matchMedia =
      window.matchMedia ||
      (() => ({
        matches: false,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
  });

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    transactionLineItems.mockImplementation(() => Promise.resolve({ data: lineItems }));
  });

  it('shows the short "Your details" step with the order summary beside it', async () => {
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Your details' })).toBeInTheDocument();
    expect(screen.getByText('Checkout, step 1 of 2')).toBeInTheDocument();
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('First name')).toBeInTheDocument();
    expect(screen.getByLabelText('Last name')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    // Only these four fields: no display name, no phone, no badge style
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    // The terms box is there and is not ticked for the visitor
    const terms = screen.getByRole('checkbox');
    expect(terms).not.toBeChecked();
    expect(screen.getByRole('link', { name: /Terms of Service/ })).toHaveAttribute(
      'href',
      '/terms-of-service'
    );
    expect(screen.getByRole('link', { name: /Privacy Policy/ })).toHaveAttribute(
      'href',
      '/privacy-policy'
    );
    // "Already have an account? Log in"
    expect(screen.getByText(/Already have an account\?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/checkout/your-details?mode=login'
    );

    // The order summary
    const summary = screen.getByRole('complementary', { name: 'Your order' });
    expect(within(summary).getByText('Blue shield')).toBeInTheDocument();
    expect(within(summary).getByText('From @comicfan')).toBeInTheDocument();
    expect(await within(summary).findByTestId('summary-breakdown')).toBeInTheDocument();
    expect(transactionLineItems).toHaveBeenCalledWith({
      orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping' },
      listingId: new UUID(SHIELD),
      isOwnListing: false,
    });
    // No "Sign up to buy" anywhere
    expect(screen.queryByText(/sign up to buy/i)).not.toBeInTheDocument();
  });

  it('keeps "Continue to payment" off until the terms box is ticked', async () => {
    setup();
    const user = userEvent.setup();
    await fillDetails(user, { tick: false });
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeEnabled();
  });

  it('makes the account with the same request as the create account page, then goes to payment for the same item', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));

    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(CHECKOUT_PATH);

    expect(sdk.currentUser.create).toHaveBeenCalledTimes(1);
    expect(sdk.currentUser.create.mock.calls[0][0]).toEqual({
      email: 'sam@example.com',
      password: 'superhero1',
      firstName: 'Sam',
      lastName: 'Fan',
      publicData: { userType: 'fan' },
      privateData: {},
      protectedData: { terms: ['tos-and-privacy'] },
    });
    expect(sdk.login).toHaveBeenCalledWith({ username: 'sam@example.com', password: 'superhero1' });
  });

  it('keeps both items of a signed-out cart when the account is made in checkout', async () => {
    writeGuestCart([SHIELD, HELMET]);
    const { sdk, store } = setup({ withKeeper: true });
    const user = userEvent.setup();
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));

    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    await waitFor(() => expect(sdk.account.cart).toEqual([SHIELD, HELMET]));
    expect(readGuestCart()).toEqual([]);
    expect(store.getState().user.currentUser.attributes.profile.privateData.cart).toEqual([
      SHIELD,
      HELMET,
    ]);
  });

  it('says so in a friendly way when the email already has an account, and offers "Log in" and "Forgot password"', async () => {
    setup({ sdk: makeSdk({ emailTaken: true }) });
    const user = userEvent.setup();
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));

    const note = await screen.findByTestId('email-taken');
    expect(note).toHaveTextContent('You already have a CapeSwap account');
    expect(note).toHaveTextContent('This email already has an account.');
    const logIn = within(note).getByRole('link', { name: 'Log in' });
    expect(logIn).toHaveAttribute('href', '/checkout/your-details?mode=login');
    const forgot = within(note).getByRole('link', { name: /Forgot password/ });
    expect(forgot).toHaveAttribute('href', '/recover-password');
    expect(forgot).toHaveAttribute('target', '_blank');
    // What the visitor typed is still there
    expect(screen.getByLabelText('First name')).toHaveValue('Sam');
    expect(screen.getByLabelText('Password')).toHaveValue('superhero1');
    expect(screen.getByRole('checkbox')).toBeChecked();
    // The visitor is still in checkout, and no email is put in any address
    expect(screen.queryByTestId('payment')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).not.toHaveTextContent('@');

    // "Log in" opens the log-in form with the email filled in
    await user.click(logIn);
    expect(screen.getByTestId('log-in-form')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.com');
    expect(screen.getByTestId('where')).toHaveTextContent('/checkout/your-details?mode=login');
  });

  it('logs in and goes straight to payment for the same item', async () => {
    const { sdk } = setup({ search: '?mode=login' });
    const user = userEvent.setup();
    expect(
      screen.getByText('Log in to your CapeSwap account to go on to payment.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your free account' })).toHaveAttribute(
      'href',
      '/checkout/your-details'
    );
    await user.type(screen.getByLabelText('Email'), 'sam@example.com');
    await user.type(screen.getByLabelText('Password'), 'superhero1');
    await user.click(screen.getByRole('button', { name: 'Log in and continue' }));

    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(CHECKOUT_PATH);
    expect(sdk.currentUser.create).not.toHaveBeenCalled();
  });

  it('says so when the password is wrong', async () => {
    setup({ sdk: makeSdk({ wrongPassword: true }), search: '?mode=login' });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'sam@example.com');
    await user.type(screen.getByLabelText('Password'), 'not-it-at-all');
    await user.click(screen.getByRole('button', { name: 'Log in and continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not right.'
    );
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.com');
    expect(screen.queryByTestId('payment')).not.toBeInTheDocument();
  });

  it('finds the item again after a refresh, from the browser tab', async () => {
    storeData(orderData, shield, null, 'CheckoutPage');
    setup({ inStore: false });
    const summary = screen.getByRole('complementary', { name: 'Your order' });
    expect(within(summary).getByText('Blue shield')).toBeInTheDocument();
    await screen.findByTestId('summary-breakdown');
  });

  it('asks the visitor to choose the item again when the item is not known any more', () => {
    setup({ inStore: false });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Choose your item again' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the item' })).toHaveAttribute(
      'href',
      `/l/blue-shield/${SHIELD}`
    );
    expect(screen.getByRole('link', { name: 'View cart' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByTestId('your-details-form')).not.toBeInTheDocument();
  });

  it('offers "Shop all" when it is not known where the visitor came from', () => {
    setup({ inStore: false, from: null });
    expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');
  });

  it('sends a signed-in buyer straight on to payment', async () => {
    const { sdk } = setup({ signedIn: true });
    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(sdk.currentUser.create).not.toHaveBeenCalled();
  });
});

describe('CheckoutDetailsPage helpers', () => {
  const routes = getRouteConfiguration();

  it('only follows a checkout address', () => {
    expect(isCheckoutPath(CHECKOUT_PATH, routes)).toBe(true);
    expect(isCheckoutPath('/', routes)).toBe(false);
    expect(isCheckoutPath('//evil.example.com/l/a/b/checkout', routes)).toBe(false);
    expect(isCheckoutPath('https://evil.example.com', routes)).toBe(false);
    expect(isCheckoutPath(`/l/blue-shield/${SHIELD}`, routes)).toBe(false);
    expect(isCheckoutPath(null, routes)).toBe(false);
  });

  it('goes to the checkout of the item kept for checkout first', () => {
    expect(getCheckoutPath({ listing: shield, from: '/somewhere', routes })).toEqual(CHECKOUT_PATH);
    expect(getCheckoutPath({ listing: null, from: CHECKOUT_PATH, routes })).toEqual(CHECKOUT_PATH);
    expect(getCheckoutPath({ listing: null, from: '/account', routes })).toBeNull();
  });

  it('gives a new account the buyer user type', () => {
    expect(getBuyerUserType([{ userType: 'fan' }])).toEqual('fan');
    expect(
      getBuyerUserType([
        { userType: 'seller', roles: { customer: false, provider: true } },
        { userType: 'buyer', roles: { customer: true, provider: false } },
      ])
    ).toEqual('buyer');
    expect(getBuyerUserType([])).toBeNull();
  });

  it('sends a signed-out visitor at checkout to "Your details", and leaves the cart page open', () => {
    const checkout = routes.find(r => r.name === 'CheckoutPage');
    expect(checkout.auth).toBe(true);
    expect(checkout.authPage).toEqual('CheckoutDetailsPage');
    const details = routes.find(r => r.name === 'CheckoutDetailsPage');
    expect(details.path).toEqual('/checkout/your-details');
    expect(details.auth).toBeFalsy();
    expect(routes.find(r => r.name === 'CartPage').auth).toBeFalsy();
  });
});

// CapeSwap New 12 (2): guest checkout, the "quiet account"
describe('CheckoutDetailsPage: guest checkout (New 12, 2)', () => {
  // As on Dev (Dec 15): the Fan user type's sign-up form requires a display name
  const devConfig = () =>
    getConfig({
      fanSettings: {
        defaultUserFields: { displayName: true, phoneNumber: true },
        displayNameSettings: { displayInSignUp: true, required: true },
      },
    });
  const GUEST_INTRO =
    'Go on to payment without a password. Your order is saved in a CapeSwap account under this email.';
  const SET_PASSWORD_LATER =
    'We will email you a link to set a password later, so you can come back to your order.';

  const fillGuest = async (user, { email = 'sam@example.com', displayName = 'SamF' } = {}) => {
    await user.type(screen.getByLabelText('Email'), email);
    await user.type(screen.getByLabelText('First name'), 'Sam');
    await user.type(screen.getByLabelText('Last name'), 'Fan');
    if (displayName) {
      await user.type(screen.getByLabelText('Display name'), displayName);
    }
    await user.click(screen.getByRole('checkbox'));
  };

  beforeAll(() => {
    window.matchMedia =
      window.matchMedia ||
      (() => ({
        matches: false,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
  });

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    transactionLineItems.mockImplementation(() => Promise.resolve({ data: lineItems }));
  });

  // The page alone, without the test's "where am I" line
  const pageHtml = container => {
    const copy = container.cloneNode(true);
    copy.querySelector('[data-testid="where"]').remove();
    return copy.innerHTML;
  };

  it('switch off: no guest option anywhere, and ?mode=guest is the create account form as before', () => {
    const off = setup({ guestSwitch: false, search: '?mode=guest' });
    expect(pageHtml(off.container)).not.toMatch(/guest/i);
    expect(screen.queryByTestId('guest-details-form')).not.toBeInTheDocument();
    expect(screen.getByTestId('your-details-form')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    const offHtml = pageHtml(off.container);
    testingLibrary.cleanup();

    // The very same page as without the switch and without ?mode=guest
    const today = setup({ search: '' });
    expect(pageHtml(today.container)).toEqual(offHtml);
    testingLibrary.cleanup();

    const logIn = setup({ guestSwitch: false, search: '?mode=login' });
    expect(pageHtml(logIn.container)).not.toMatch(/guest/i);
    expect(screen.getByTestId('log-in-form')).toBeInTheDocument();
  });

  it('switch on: "Continue as a guest" sits next to "Log in" and "Create your free account"', () => {
    setup({ guestSwitch: true });
    const guestLink = screen.getByRole('link', { name: 'Continue as a guest' });
    expect(guestLink).toHaveAttribute('href', '/checkout/your-details?mode=guest');
    expect(screen.getByText(/Rather not choose a password now\?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    // The create account form itself is unchanged
    expect(screen.getByTestId('your-details-form')).toBeInTheDocument();
    testingLibrary.cleanup();

    setup({ guestSwitch: true, search: '?mode=login' });
    expect(screen.getByRole('link', { name: 'Continue as a guest' })).toHaveAttribute(
      'href',
      '/checkout/your-details?mode=guest'
    );
    expect(screen.getByRole('link', { name: 'Create your free account' })).toBeInTheDocument();
  });

  it('asks only email, name, the required display name and the terms; no password', async () => {
    setup({ guestSwitch: true, search: '?mode=guest', config: devConfig() });
    const user = userEvent.setup();
    expect(screen.getByTestId('guest-details-form')).toBeInTheDocument();
    expect(screen.getByText(GUEST_INTRO)).toBeInTheDocument();
    expect(screen.getByText(SET_PASSWORD_LATER)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('First name')).toBeInTheDocument();
    expect(screen.getByLabelText('Last name')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    // The same terms box and links as the create account form, not ticked for the visitor
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByText(/I accept the/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Terms of Service/ })).toHaveAttribute(
      'href',
      '/terms-of-service'
    );
    expect(screen.getByRole('link', { name: /Privacy Policy/ })).toHaveAttribute(
      'href',
      '/privacy-policy'
    );
    // The other two choices
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/checkout/your-details?mode=login'
    );
    expect(screen.getByRole('link', { name: 'Create your free account' })).toHaveAttribute(
      'href',
      '/checkout/your-details'
    );

    // Every required field and the terms box are needed before going on
    const submit = screen.getByRole('button', { name: 'Continue to payment' });
    expect(submit).toBeDisabled();
    await fillGuest(user, { displayName: '' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Display name'), 'SamF');
    expect(submit).toBeEnabled();
    await user.click(screen.getByRole('checkbox'));
    expect(submit).toBeDisabled();
  });

  it('makes the account with a random password, asks for the set-password email, then goes on to payment', async () => {
    let finishEmail;
    const sdk = makeSdk({
      passwordReset: () =>
        new Promise(resolve => {
          finishEmail = resolve;
        }),
    });
    const { store } = setup({ guestSwitch: true, search: '?mode=guest', config: devConfig(), sdk });
    const user = userEvent.setup();
    await fillGuest(user, { email: '  sam@example.com ' });
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));

    // The same sign-up request as the create account page, with a password nobody typed
    await waitFor(() => expect(sdk.currentUser.create).toHaveBeenCalledTimes(1));
    const params = sdk.currentUser.create.mock.calls[0][0];
    expect(params).toEqual({
      email: 'sam@example.com',
      password: expect.stringMatching(/^[A-Za-z0-9]{40}$/),
      firstName: 'Sam',
      lastName: 'Fan',
      displayName: 'SamF',
      publicData: { userType: 'fan' },
      privateData: {},
      protectedData: { terms: ['tos-and-privacy'] },
    });
    // Signed in with it, then Sharetribe's own "reset password" email is asked for
    await waitFor(() => expect(sdk.passwordReset.request).toHaveBeenCalledTimes(1));
    expect(sdk.login).toHaveBeenCalledWith({
      username: 'sam@example.com',
      password: params.password,
    });
    expect(sdk.passwordReset.request).toHaveBeenCalledWith({ email: 'sam@example.com' });
    expect(sdk.currentUser.create.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.login.mock.invocationCallOrder[0]
    );
    expect(sdk.login.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.passwordReset.request.mock.invocationCallOrder[0]
    );
    expect(store.getState().auth.isAuthenticated).toBe(true);
    // Payment waits for that answer
    expect(screen.queryByTestId('payment')).not.toBeInTheDocument();
    const guestForm = screen.getByTestId('guest-details-form');
    expect(guestForm.querySelector('button[type="submit"]')).toBeDisabled();

    finishEmail({});
    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(CHECKOUT_PATH);
    // The password is never shown or put in the address
    expect(document.body.innerHTML).not.toContain(params.password);
    expect(screen.getByTestId('where')).not.toHaveTextContent('@');
  });

  it('a new password every time', async () => {
    const passwords = [];
    for (let i = 0; i < 2; i++) {
      const { sdk } = setup({ guestSwitch: true, search: '?mode=guest', config: devConfig() });
      const user = userEvent.setup();
      await fillGuest(user);
      await user.click(screen.getByRole('button', { name: 'Continue to payment' }));
      expect(await screen.findByTestId('payment')).toBeInTheDocument();
      passwords.push(sdk.currentUser.create.mock.calls[0][0].password);
      testingLibrary.cleanup();
    }
    expect(passwords[0]).not.toEqual(passwords[1]);
  });

  it('still goes on to payment when the set-password email cannot be asked for', async () => {
    const sdk = makeSdk({ passwordReset: () => Promise.reject(new Error('Network')) });
    setup({ guestSwitch: true, search: '?mode=guest', config: devConfig(), sdk });
    const user = userEvent.setup();
    await fillGuest(user);
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));
    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(sdk.passwordReset.request).toHaveBeenCalledTimes(1);
  });

  it('makes nothing when the email already has an account, and offers "Log in" and "Forgot password"', async () => {
    const sdk = makeSdk({ emailTaken: true });
    setup({ guestSwitch: true, search: '?mode=guest', config: devConfig(), sdk });
    const user = userEvent.setup();
    await fillGuest(user);
    await user.click(screen.getByRole('button', { name: 'Continue to payment' }));

    const note = await screen.findByTestId('email-taken');
    expect(note).toHaveTextContent('You already have a CapeSwap account');
    const logIn = within(note).getByRole('link', { name: 'Log in' });
    expect(logIn).toHaveAttribute('href', '/checkout/your-details?mode=login');
    const forgot = within(note).getByRole('link', { name: /Forgot password/ });
    expect(forgot).toHaveAttribute('href', '/recover-password');
    // No sign-in, no email, no payment
    expect(sdk.login).not.toHaveBeenCalled();
    expect(sdk.passwordReset.request).not.toHaveBeenCalled();
    expect(screen.queryByTestId('payment')).not.toBeInTheDocument();
    // What the visitor typed is still there
    expect(screen.getByLabelText('First name')).toHaveValue('Sam');

    // "Log in" opens the log-in form with the email filled in
    await user.click(logIn);
    expect(screen.getByTestId('log-in-form')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.com');
  });

  it('asks no display name when Console does not require one', () => {
    setup({ guestSwitch: true, search: '?mode=guest' });
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });

  it('sends a signed-in buyer straight on to payment, also from the guest form', async () => {
    const { sdk } = setup({ guestSwitch: true, search: '?mode=guest', signedIn: true });
    expect(await screen.findByTestId('payment')).toBeInTheDocument();
    expect(sdk.currentUser.create).not.toHaveBeenCalled();
    expect(sdk.passwordReset.request).not.toHaveBeenCalled();
  });
});
