import React from 'react';
import '@testing-library/jest-dom';

import { pickCategoryFields } from '../../../../util/fieldHelpers';
import { fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import EditListingDetailsForm from './EditListingDetailsForm';

const { screen, userEvent } = testingLibrary;

const noop = () => null;

describe('EditListingDetailsForm', () => {
  it('Check that shipping fees can be given and submit button activates', async () => {
    const user = userEvent.setup();
    const saveActionMsg = 'Save details';

    const selectableListingTypes = [
      {
        listingType: 'sell-bicycles',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
      },
    ];

    const listingFieldsConfig = [
      {
        key: 'clothing',
        label: 'Clothing',
        scope: 'public',
        listingTypeConfig: {
          limitToListingTypeIds: true,
          listingTypeIds: ['sell-bicycles'],
        },
        schemaType: 'enum',
        enumOptions: [
          { option: 'men', label: 'Men' },
          { option: 'women', label: 'Women' },
          { option: 'kids', label: 'Kids' },
        ],
        filterConfig: {
          showFilter: true,
          label: 'Clothing',
        },
        showConfig: {
          label: 'Clothing',
          isDetail: true,
        },
        saveConfig: {
          label: 'Clothing',
        },
      },
      {
        key: 'amenities',
        label: 'Amenities',
        scope: 'public',
        listingTypeConfig: {
          limitToListingTypeIds: true,
          listingTypeIds: ['rent-bicycles-daily', 'rent-bicycles-nightly', 'rent-bicycles-hourly'],
        },
        schemaType: 'multi-enum',
        enumOptions: [
          { option: 'towels', label: 'Towels' },
          { option: 'bathroom', label: 'Bathroom' },
          { option: 'swimming_pool', label: 'Swimming pool' },
          { option: 'barbeque', label: 'Barbeque' },
        ],
        filterConfig: {
          showFilter: true,
          label: 'Amenities',
        },
        showConfig: {
          label: 'Amenities',
        },
        saveConfig: {
          label: 'Amenities',
        },
      },
    ];

    render(
      <EditListingDetailsForm
        intl={fakeIntl}
        dispatch={noop}
        onListingTypeChange={noop}
        onSubmit={v => v}
        saveActionMsg={saveActionMsg}
        updated={false}
        updateInProgress={false}
        disabled={false}
        ready={false}
        listingFieldsConfig={listingFieldsConfig}
        categoryPrefix="categoryLevel"
        selectableCategories={[]}
        pickSelectedCategories={values => pickCategoryFields(values, 'categoryLevel', 1, [])}
        selectableListingTypes={selectableListingTypes}
        hasExistingListingType={true}
        initialValues={selectableListingTypes[0]}
        marketplaceCurrency="EUR"
      />
    );

    // Pickup fields
    const title = 'EditListingDetailsForm.title';
    expect(screen.getByText(title)).toBeInTheDocument();

    const description = 'HeroDrop.quickList.descriptionLabel';
    expect(screen.getByText(description)).toBeInTheDocument();

    // Test that save button is disabled at first
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeDisabled();

    // Fill mandatory attributes
    await user.type(screen.getByRole('textbox', { name: title }), 'My Listing');
    await user.type(screen.getByRole('textbox', { name: description }), 'Lorem ipsum');

    // Fill custom listing field
    await user.selectOptions(screen.getByLabelText('Clothing'), 'kids');

    // CapeSwap In-Hand Promise (8): an item that is bought needs the "in hand" tick
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeDisabled();
    await user.click(
      screen.getByRole('checkbox', { name: 'HeroDrop.firsts.inHand.checkboxLabel' })
    );

    // CapeSwap Family Mode (10): and the mature question answered
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'HeroDrop.firsts.mature.no' }));

    // Test that save button is enabled
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeEnabled();
  });

  it('keeps required fields in view and folds the optional ones (fix #28)', async () => {
    const user = userEvent.setup();
    const saveActionMsg = 'Save details';
    const selectableListingTypes = [
      {
        listingType: 'sell-bicycles',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
      },
    ];
    const enumField = (key, isRequired) => ({
      key,
      label: key,
      scope: 'public',
      schemaType: 'enum',
      enumOptions: [{ option: 'a', label: 'A' }, { option: 'b', label: 'B' }],
      showConfig: { label: key },
      saveConfig: { label: key, isRequired },
    });

    render(
      <EditListingDetailsForm
        intl={fakeIntl}
        dispatch={noop}
        onListingTypeChange={noop}
        onSubmit={v => v}
        saveActionMsg={saveActionMsg}
        updated={false}
        updateInProgress={false}
        disabled={false}
        ready={false}
        listingFieldsConfig={[enumField('Universe', true), enumField('Box', false)]}
        categoryPrefix="categoryLevel"
        selectableCategories={[]}
        pickSelectedCategories={values => pickCategoryFields(values, 'categoryLevel', 1, [])}
        selectableListingTypes={selectableListingTypes}
        hasExistingListingType={true}
        initialValues={selectableListingTypes[0]}
        marketplaceCurrency="EUR"
      />
    );

    const fold = screen.getByText('HeroDrop.quickList.moreDetails').closest('details');
    expect(fold).not.toBeNull();
    expect(fold).toContainElement(screen.getByLabelText('Box'));
    expect(fold).not.toContainElement(screen.getByLabelText('Universe'));

    // Title, the required field, In hand and Mature are enough: no description needed
    await user.type(
      screen.getByRole('textbox', { name: 'EditListingDetailsForm.title' }),
      'My Listing'
    );
    await user.selectOptions(screen.getByLabelText('Universe'), 'a');
    await user.click(
      screen.getByRole('checkbox', { name: 'HeroDrop.firsts.inHand.checkboxLabel' })
    );
    await user.click(screen.getByRole('radio', { name: 'HeroDrop.firsts.mature.no' }));
    expect(screen.getByRole('button', { name: saveActionMsg })).toBeEnabled();
  });
});
