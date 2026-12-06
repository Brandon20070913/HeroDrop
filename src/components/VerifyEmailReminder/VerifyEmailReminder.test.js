import React from 'react';
import '@testing-library/jest-dom';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';

import configureStore from '../../store';
import { IntlProvider } from '../../util/reactIntl';
import { createCurrentUser } from '../../util/testData';
import { getRouteConfiguration, testingLibrary } from '../../util/testHelpers';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';
import messages from '../../translations/en.json';

import ModalMissingInformation from '../ModalMissingInformation/ModalMissingInformation';
import VerifyEmailReminder from './VerifyEmailReminder';

const { render, screen, userEvent } = testingLibrary;

const tooManyError = () => {
  const e = new Error('Too many');
  e.status = 429;
  e.data = { errors: [{ status: 429, code: 'email-too-many-verification-requests' }] };
  return e;
};

const setup = ({ sendVerificationEmail = jest.fn(() => Promise.resolve({})) } = {}) => {
  const sdk = { currentUser: { sendVerificationEmail } };
  const store = configureStore({ initialState: {}, sdk });
  render(
    <RouteConfigurationProvider value={getRouteConfiguration()}>
      <IntlProvider locale="en" messages={messages} textComponent="span">
        <Provider store={store}>
          <MemoryRouter>
            <VerifyEmailReminder email="sam@example.com" />
          </MemoryRouter>
        </Provider>
      </IntlProvider>
    </RouteConfigurationProvider>
  );
  return { sdk };
};

describe('VerifyEmailReminder', () => {
  it('says the order is placed and why the email should be confirmed', () => {
    setup();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Confirm your email to get updates about this order',
      })
    ).toBeInTheDocument();
    const note = screen.getByTestId('verify-email-reminder');
    expect(note).toHaveTextContent('Your order is placed. We sent a link to sam@example.com.');
    expect(note).toHaveTextContent('those emails are not sent later');
    expect(screen.getByRole('link', { name: 'Wrong email? Change it' })).toHaveAttribute(
      'href',
      '/account/contact-details'
    );
  });

  it('sends the link again on a click', async () => {
    const { sdk } = setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));

    expect(sdk.currentUser.sendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toHaveTextContent('Sent. Check your inbox');
  });

  it('says so when too many links were sent', async () => {
    setup({ sendVerificationEmail: jest.fn(() => Promise.reject(tooManyError())) });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'We have sent several links already.'
    );
  });
});

describe('ModalMissingInformation on the order page', () => {
  // The pop-up appears after a later update of the page, as on the site
  const renderAt = path => {
    const store = configureStore({ initialState: {} });
    const props = {
      id: 'MissingInformationReminder',
      currentUser: createCurrentUser('buyer-1', { emailVerified: false }),
      currentUserHasListings: false,
      currentUserHasOrders: true,
      location: { pathname: path },
      onManageDisableScrolling: () => {},
      onResendVerificationEmail: () => {},
      sendVerificationEmailInProgress: false,
      sendVerificationEmailError: null,
    };
    // The pop-up opens in a layer of its own, as on the site
    const tree = extra => (
      <>
        <div id="root">
          <RouteConfigurationProvider value={getRouteConfiguration()}>
            <IntlProvider locale="en" messages={messages} textComponent="span">
              <Provider store={store}>
                <MemoryRouter>
                  <ModalMissingInformation {...props} {...extra} />
                </MemoryRouter>
              </Provider>
            </IntlProvider>
          </RouteConfigurationProvider>
        </div>
        <div id="portal-root"></div>
      </>
    );
    const result = render(tree());
    result.rerender(tree({ sendVerificationEmailInProgress: false, currentUserHasOrders: true }));
    return result;
  };

  it('is not shown on the buyer’s order page, which has the soft note', () => {
    renderAt('/order/11111111-1111-4111-8111-111111111111');
    expect(screen.queryByText('Please verify your email address')).not.toBeInTheDocument();
  });

  it('still shows on other pages, as before', () => {
    renderAt('/s');
    expect(screen.getByText('Please verify your email address')).toBeInTheDocument();
  });
});
