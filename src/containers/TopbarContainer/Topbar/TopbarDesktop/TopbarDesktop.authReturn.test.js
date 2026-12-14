import React, { useEffect } from 'react';
import '@testing-library/jest-dom';
import { useHistory, useLocation } from 'react-router-dom';

import { mergeConfig } from '../../../../config/mergeConfig';
import { fakeIntl } from '../../../../util/testData';
import {
  getDefaultConfiguration,
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../../../util/testHelpers';

import TopbarDesktop from './TopbarDesktop';

const { screen, userEvent } = testingLibrary;

const config = mergeConfig(getHostedConfiguration(), getDefaultConfiguration());

// Starts the test on an item page, and shows where a click leads
const StartOn = ({ path }) => {
  const history = useHistory();
  useEffect(() => {
    history.push(path);
  }, []);
  return null;
};
const Address = () => {
  const location = useLocation();
  return (
    <output data-testid="address">
      {location.pathname}
      {location.state?.from ? ` from ${location.state.from}` : ''}
    </output>
  );
};

// User friction #28: Log in and Sign up in the top bar come back to the page after
describe('TopbarDesktop Log in and Sign up', () => {
  const renderSignedOut = () =>
    render(
      <>
        <StartOn path="/l/red-cape/123?mobilemenu=open" />
        <TopbarDesktop
          config={config}
          currentUser={null}
          currentPage="ListingPage"
          isAuthenticated={false}
          notificationCount={0}
          intl={fakeIntl}
          onLogout={() => {}}
          onSearchSubmit={() => {}}
          showSearchForm={false}
          showCreateListingsLink={true}
        />
        <Address />
      </>,
      { config }
    );

  it('Log in keeps the page to come back to', async () => {
    renderSignedOut();
    await userEvent.click(screen.getByRole('link', { name: 'TopbarDesktop.login' }));
    expect(screen.getByTestId('address')).toHaveTextContent('/login from /l/red-cape/123');
  });

  it('Sign up keeps it too', async () => {
    renderSignedOut();
    await userEvent.click(screen.getByRole('link', { name: 'TopbarDesktop.signup' }));
    expect(screen.getByTestId('address')).toHaveTextContent('/signup from /l/red-cape/123');
  });
});
