import defaultConfig from '../../../../config/configDefault';
import { pickCategoryFields } from '../../../../util/fieldHelpers';

import EditListingDetailsForm from './EditListingDetailsForm';

const noop = () => {};
const selectableListingTypes = [
  {
    listingType: 'sell-bicycles',
    label: 'Sell bicycles',
    transactionProcessAlias: 'default-purchase/release-1',
    unitType: 'item',
  },
];

const selectableCategories = [
  {
    subcategories: [
      {
        name: 'Adidas',
        id: 'adidas',
      },
      {
        name: 'Nike',
        id: 'nike',
      },
    ],
    name: 'Sneakers',
    id: 'sneakers',
  },
  {
    subcategories: [
      {
        name: 'City bikes',
        id: 'city-bikes',
      },
      {
        name: 'Mountain bikes',
        id: 'mountain-bikes',
      },
    ],
    name: 'Bikes',
    id: 'bikes',
  },
];

export const WithInitialValues = {
  component: EditListingDetailsForm,
  props: {
    formId: 'WithInitialValues',
    onSubmit: values => {
      console.log('Submit EditListingDetailsForm with (unformatted) values:', values);
    },
    saveActionMsg: 'Save description',
    disabled: false,
    ready: false,
    updated: false,
    updateInProgress: false,
    selectableListingTypes: selectableListingTypes,
    onListingTypeChange: noop,
    listingConfig: defaultConfig.listing,
    selectableCategories: selectableCategories,
    pickSelectedCategories: values => pickCategoryFields(values, 'categoryLevel', 1, []),
    initialValues: {
      title: 'Listing',
      description: 'Lorem ipsum',
      listingType: 'sell-bicycles',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'sneakers',
      categoryLevel2: 'adidas',
    },
  },
  group: 'page:EditListingPage',
};

const selectableListingTypes2 = [
  {
    listingType: 'daily-booking',
    label: 'Daily booking',
    transactionProcessAlias: 'default-booking/release-1',
    unitType: 'day',
  },
  {
    listingType: 'sell-bicycles',
    label: 'Sell bicycles',
    transactionProcessAlias: 'default-purchase/release-1',
    unitType: 'item',
  },
];

export const MultipleProcessInfos = {
  component: EditListingDetailsForm,
  props: {
    formId: 'MultipleProcessInfos',
    onSubmit: values => {
      console.log('Submit EditListingDetailsForm with (unformatted) values:', values);
    },
    saveActionMsg: 'Save description',
    disabled: false,
    ready: false,
    updated: false,
    updateInProgress: false,
    selectableListingTypes: selectableListingTypes2,
    selectableCategories: selectableCategories,
    pickSelectedCategories: values => pickCategoryFields(values, 'categoryLevel', 1, []),
    onListingTypeChange: noop,
    listingConfig: defaultConfig.listing,
  },
  group: 'page:EditListingPage',
};

export const ChooseListingCategory = {
  component: EditListingDetailsForm,
  props: {
    formId: 'ChooseListingCategory',
    onSubmit: values => {
      console.log('Submit EditListingDetailsForm with (unformatted) values:', values);
    },
    saveActionMsg: 'Save description',
    disabled: false,
    ready: false,
    updated: false,
    updateInProgress: false,
    selectableListingTypes: selectableListingTypes2,
    selectableCategories: selectableCategories,
    pickSelectedCategories: values => pickCategoryFields(values, 'categoryLevel', 1, []),
    onCategoryChange: noop,
    onListingTypeChange: noop,
    listingConfig: defaultConfig.listing,
  },
  group: 'page:EditListingPage',
};

// CapeSwap AI: the form after Snap and list filled it in. Each filled field's label says
// "AI suggestion" and how sure the AI was, until the seller changes the value.
const aiCategories = [
  { id: 'comics', name: 'Comics' },
  { id: 'action-figures', name: 'Action figures' },
];
const aiListingFields = [
  {
    key: 'universe',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'marvel', label: 'Marvel' }, { option: 'dc', label: 'DC' }],
    saveConfig: { label: 'Universe', isRequired: true },
  },
  {
    key: 'condition',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [
      { option: 'new-sealed', label: 'New or sealed' },
      { option: 'like-new', label: 'Like new' },
    ],
    saveConfig: { label: 'Condition', isRequired: true },
  },
];

export const WithAiSuggestions = {
  component: EditListingDetailsForm,
  props: {
    formId: 'WithAiSuggestions',
    marketplaceCurrency: 'USD',
    onSubmit: values => {
      console.log('Submit EditListingDetailsForm with (unformatted) values:', values);
    },
    saveActionMsg: 'Next',
    disabled: false,
    ready: false,
    updated: false,
    updateInProgress: false,
    selectableListingTypes,
    onListingTypeChange: noop,
    selectableCategories: aiCategories,
    categoryPrefix: 'categoryLevel',
    pickSelectedCategories: values => pickCategoryFields(values, 'categoryLevel', 1, aiCategories),
    listingFieldsConfig: aiListingFields,
    initialValues: {
      title: 'Hasbro Marvel Legends Retro Spider-Man F3695',
      description:
        'A Marvel Legends Retro Collection Spider-Man, sealed on its card.\n\nThe card has a soft crease on the top left corner and a small scuff on the bubble.',
      listingType: 'sell-bicycles',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'action-figures',
      pub_universe: 'marvel',
      pub_condition: 'new-sealed',
    },
    aiNotes: {
      title: { value: 'Hasbro Marvel Legends Retro Spider-Man F3695', confidence: 'high' },
      description: {
        value:
          'A Marvel Legends Retro Collection Spider-Man, sealed on its card.\n\nThe card has a soft crease on the top left corner and a small scuff on the bubble.',
        confidence: 'medium',
      },
      categoryLevel1: { value: 'action-figures', confidence: 'high' },
      pub_universe: { value: 'marvel', confidence: 'high' },
      pub_condition: { value: 'new-sealed', confidence: 'low' },
    },
  },
  group: 'page:EditListingPage',
};
