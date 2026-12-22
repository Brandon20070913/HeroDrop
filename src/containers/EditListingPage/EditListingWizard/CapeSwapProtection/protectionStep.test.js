import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders as render } from '../../../../util/testHelpers';
import { fakeIntl } from '../../../../util/testData';
import config from '../../../../config/configProtectionSuite';
import { hasProtectionStep, isProtectionStepDone } from '../../../../util/capeswapProtection';
import { tabsForListingType } from '../EditListingWizard';
import EditListingProtectionPanel from './EditListingProtectionPanel';

const purchase = { listingType: 'sell', transactionType: { process: 'default-purchase' } };
const numbers = Object.keys(config.numbers).reduce(
  (all, name) => ({ ...all, [name]: config.numbers[name].value }),
  {}
);
const on = (...names) => ({
  on: names.reduce((all, name) => ({ ...all, [name]: true }), {}),
  numbers,
});
const image = id => ({ id: { uuid: id }, type: 'image', attributes: { variants: {} } });
const lego = (publicData = {}) => ({
  id: { uuid: 'listing-1' },
  type: 'ownListing',
  images: [image('p1'), image('p2')],
  attributes: {
    title: 'LEGO 76178 Daily Bugle',
    price: { amount: 5000, currency: 'USD' },
    publicData: { categoryLevel1: 'lego-sets', box: 'opened', ...publicData },
    metadata: {},
  },
});

describe('the "Buyer protection" step', () => {
  it('is the last step, only for a listing that needs it', () => {
    expect(hasProtectionStep(lego(), null, on('flatLay'))).toBe(true);
    expect(hasProtectionStep(lego(), null, on())).toBe(false);
    expect(hasProtectionStep(lego({ box: 'sealed' }), null, on('flatLay'))).toBe(false);
    const tabs = tabsForListingType('default-purchase', purchase, {}, lego(), [], true, true);
    expect(tabs[tabs.length - 1]).toBe('protection');
    expect(tabsForListingType('default-purchase', purchase, {}, lego(), [], true)).not.toContain(
      'protection'
    );
  });

  it('counts as done while the code photo waits for the team', () => {
    const waiting = lego();
    waiting.attributes.metadata = { photoProofPending: { imageId: 'p1' } };
    expect(isProtectionStepDone(waiting, null, on('proofCode'))).toBe(true);
    expect(isProtectionStepDone(lego(), null, on('proofCode'))).toBe(false);
  });

  it('stops "100% complete" without the flat-lay photo, and saves both together', () => {
    const onSubmit = jest.fn();
    const listing = lego();
    render(
      <EditListingProtectionPanel
        listing={listing}
        images={listing.images}
        onSubmit={onSubmit}
        submitButtonText="Publish"
        updatePageTitle={() => null}
        intl={fakeIntl}
        errors={{}}
      />,
      { initialState: { capeswapProtection: { protection: on('flatLay') } } }
    );
    fireEvent.click(screen.getByDisplayValue('complete'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('HeroDrop.protection.need.flat-lay')).toBeInTheDocument();

    fireEvent.click(screen.getByDisplayValue('p2'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].publicData).toMatchObject({
      contents: 'complete',
      capeswapMissingParts: null,
      capeswapProtectionPhotos: { flatLay: 'p2' },
    });
  });

  it('needs words for the missing parts', () => {
    const onSubmit = jest.fn();
    const listing = lego({ contents: 'missing', capeswapProtectionPhotos: { flatLay: 'p1' } });
    render(
      <EditListingProtectionPanel
        listing={listing}
        images={listing.images}
        onSubmit={onSubmit}
        submitButtonText="Publish"
        updatePageTitle={() => null}
        intl={fakeIntl}
        errors={{}}
      />,
      { initialState: { capeswapProtection: { protection: on('flatLay') } } }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'One minifigure' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onSubmit.mock.calls[0][0].publicData.capeswapMissingParts).toBe('One minifigure');
  });
});
