import React from 'react';
import '@testing-library/jest-dom';

import { pickCategoryFields } from '../../../../util/fieldHelpers';
import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import EditListingDetailsForm from './EditListingDetailsForm';

const { screen, userEvent } = testingLibrary;

const noop = () => null;

const listingType = {
  listingType: 'sell-bicycles',
  transactionProcessAlias: 'default-purchase/release-1',
  unitType: 'item',
};

// A fresh object every time, the way the panel makes them on each draw
const startValues = () => ({ ...listingType, pub_tags: [] });

const form = initialValues => (
  <EditListingDetailsForm
    intl={fakeIntl}
    dispatch={noop}
    onListingTypeChange={noop}
    onSubmit={v => v}
    saveActionMsg="Next"
    updated={false}
    updateInProgress={false}
    disabled={false}
    ready={false}
    listingFieldsConfig={[]}
    categoryPrefix="categoryLevel"
    selectableCategories={[]}
    pickSelectedCategories={values => pickCategoryFields(values, 'categoryLevel', 1, [])}
    selectableListingTypes={[listingType]}
    hasExistingListingType={true}
    initialValues={initialValues}
    marketplaceCurrency="USD"
  />
);

// User friction #38: on a phone, opening the menu wiped the title the seller had typed
describe('EditListingDetailsForm when the page draws again', () => {
  it('keeps what was typed when the starting values are new but the same', async () => {
    const user = userEvent.setup();
    const { rerender } = render(form(startValues()));
    const title = screen.getByRole('textbox', { name: 'EditListingDetailsForm.title' });

    await user.type(title, 'Amazing Spider-Man 300');
    rerender(form(startValues()));

    expect(screen.getByRole('textbox', { name: 'EditListingDetailsForm.title' })).toHaveValue(
      'Amazing Spider-Man 300'
    );
  });
});
