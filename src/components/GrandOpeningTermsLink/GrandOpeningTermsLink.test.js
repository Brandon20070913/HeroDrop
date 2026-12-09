import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import GrandOpeningTermsLink from './GrandOpeningTermsLink';

const { screen } = testingLibrary;

describe('GrandOpeningTermsLink', () => {
  it('opens the grand opening terms page, with a full name for screen readers', () => {
    render(<GrandOpeningTermsLink />, {
      messages: {
        'HeroDrop.promo.termsLink': 'Terms',
        'HeroDrop.promo.termsLinkLabel': 'Grand opening offer terms',
      },
    });
    const link = screen.getByRole('link', { name: 'Grand opening offer terms' });
    expect(link).toHaveAttribute('href', '/grand-opening-terms');
    expect(link).toHaveTextContent('Terms');
  });
});
