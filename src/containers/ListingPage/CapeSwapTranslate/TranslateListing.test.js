import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { useAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';

import TranslateListing from './TranslateListing';

jest.mock('../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor, userEvent } = testingLibrary;
const { UUID } = sdkTypes;

const listing = { id: new UUID('listing-1'), attributes: { title: 'LEGO 75192' } };

const setBrowserLanguages = languages => {
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
};

describe('Translate this listing', () => {
  afterEach(() => setBrowserLanguages(['en-US']));

  it('offers a translation in the browser language and labels it', async () => {
    setBrowserLanguages(['es-MX', 'en']);
    useAiFeatures.mockReturnValue({ translate: true });
    postJson.mockResolvedValue({
      ok: true,
      title: 'LEGO 75192 sellado',
      description: 'Sellado desde 2017.',
      conditionLine: null,
    });
    render(<TranslateListing listing={listing} show />);
    const button = await screen.findByRole('button', { name: /HeroDrop.translateListing.button/ });
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByText('LEGO 75192 sellado')).toBeInTheDocument());
    expect(screen.getByText('HeroDrop.translateListing.label')).toBeInTheDocument();
    expect(postJson).toHaveBeenCalledWith('/api/ai/translate', {
      listingId: 'listing-1',
      language: 'es',
    });
    await userEvent.click(screen.getByText('HeroDrop.translateListing.showOriginal'));
    expect(screen.queryByText('LEGO 75192 sellado')).toBe(null);
  });

  it('shows nothing for an English browser, with the switch off, or on your own listing', () => {
    setBrowserLanguages(['en-GB', 'es']);
    useAiFeatures.mockReturnValue({ translate: true });
    render(<TranslateListing listing={listing} show />);
    setBrowserLanguages(['de-DE']);
    render(<TranslateListing listing={listing} show={false} />);
    useAiFeatures.mockReturnValue({ translate: false });
    render(<TranslateListing listing={listing} show />);
    expect(screen.queryByRole('button')).toBe(null);
  });

  it('says so when the translation is not available', async () => {
    setBrowserLanguages(['fr-FR']);
    useAiFeatures.mockReturnValue({ translate: true });
    postJson.mockResolvedValue({ ok: false, error: 'limit-day' });
    render(<TranslateListing listing={listing} show />);
    await userEvent.click(await screen.findByRole('button'));
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.oneTap.error.limitDay')).toBeInTheDocument()
    );
  });
});
