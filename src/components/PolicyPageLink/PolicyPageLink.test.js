import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configHeroDropPolicy from '../../config/configHeroDropPolicy';

import PolicyPageLink from './PolicyPageLink';

// The switch is set by each test, whichever way the real one stands
jest.mock('../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: {
    linksOn: true,
    pages: { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' },
  },
}));

const { screen } = testingLibrary;

describe('PolicyPageLink', () => {
  afterEach(() => {
    configHeroDropPolicy.linksOn = true;
  });

  it('links to the page inside the site', () => {
    render(<PolicyPageLink page="returns">Returns and refunds</PolicyPageLink>);
    const link = screen.getByRole('link', { name: 'Returns and refunds' });
    expect(link).toHaveAttribute('href', '/p/returns-and-refunds');
    expect(link).not.toHaveAttribute('target');
  });

  it('opens the page in a new tab when asked', () => {
    render(
      <PolicyPageLink page="fees" newTab ariaLabel="What is this fee? Opens in a new tab">
        What is this fee?
      </PolicyPageLink>
    );
    const link = screen.getByRole('link', { name: 'What is this fee? Opens in a new tab' });
    expect(link).toHaveAttribute('href', '/p/fees');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveTextContent('What is this fee?');
  });

  it('draws nothing while the links are switched off', () => {
    configHeroDropPolicy.linksOn = false;
    const { container } = render(<PolicyPageLink page="fees">Fees</PolicyPageLink>);
    expect(container.querySelector('a')).toBeNull();
    expect(screen.queryByText('Fees')).toBeNull();
  });

  it('draws nothing for a page that is not one of the three', () => {
    const { container } = render(<PolicyPageLink page="other">Other</PolicyPageLink>);
    expect(container.querySelector('a')).toBeNull();
  });
});
