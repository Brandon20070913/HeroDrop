import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { NotFoundPageComponent } from './NotFoundPage';

const { screen } = testingLibrary;

const noop = () => null;

const routeConfiguration = [
  {
    path: '/',
    name: 'LandingPage',
    component: props => <div />,
  },
  {
    path: '/about',
    name: 'AboutPage',
    component: props => <div />,
  },
];

describe('NotFoundPage', () => {
  it('has placeholder for SearchForm when isKeywordSearch=true', async () => {
    render(
      <NotFoundPageComponent
        scrollingDisabled={false}
        marketplaceName="My Marketplace"
        isKeywordSearch={true}
        intl={fakeIntl}
        routeConfiguration={routeConfiguration}
        history={{
          push: noop,
        }}
      />
    );
    const placeholder = 'NotFoundPage.SearchForm.placeholder';
    expect(await screen.findByPlaceholderText(placeholder)).toBeInTheDocument();

    // TODO: when isKeywordSearch = false, the form uses LocationAutocompleteInput, which is code-splitted
  });

  // User friction #8: a plain way home
  it('links to the home page', () => {
    render(
      <NotFoundPageComponent
        scrollingDisabled={false}
        marketplaceName="My Marketplace"
        isKeywordSearch={true}
        intl={fakeIntl}
        routeConfiguration={routeConfiguration}
        history={{ push: noop }}
      />
    );
    expect(screen.getByRole('link', { name: 'HeroDrop.notFound.homeLink' })).toHaveAttribute(
      'href',
      '/'
    );
  });
});
