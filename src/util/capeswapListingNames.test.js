import { withTranslatedListingNames } from './capeswapListingNames';

const config = () => ({
  marketplaceName: 'CapeSwap',
  categoryConfiguration: {
    key: 'categoryLevel',
    categories: [
      { id: 'comics', name: 'Comics', subcategories: [{ id: 'keys', name: 'Key issues' }] },
      { id: 'statues', name: 'Statues' },
    ],
  },
  listing: {
    listingTypes: [{ listingType: 'sell-new-products', label: 'Buy Now' }],
    listingFields: [
      {
        key: 'condition',
        label: 'Condition',
        schemaType: 'enum',
        enumOptions: [{ option: 'new', label: 'New / Sealed' }, { option: 'fair', label: 'Fair' }],
        filterConfig: { label: 'Condition', group: 'secondary' },
        showConfig: { label: 'Item condition' },
        saveConfig: { label: 'Condition', isRequired: true },
      },
      {
        key: 'certNumber',
        label: 'Cert number',
        schemaType: 'text',
        helpText: 'Type the certificate number.',
      },
    ],
  },
});

const files = {
  stock: {},
  own: {
    messages: {},
    listing: {
      'category.comics': ['Comics', 'Comics (de)'],
      'category.keys': ['Key issues', 'Schlüsselhefte'],
      'category.statues': ['Old name', 'Statuen'],
      'field.condition.label': ['Condition', 'Zustand'],
      'field.condition.option.new': ['New / Sealed', 'Neu / versiegelt'],
      'field.condition.option.fair': ['Fair', ''],
      'field.certNumber.label': ['Cert number', 'Zertifikatsnummer'],
      'field.certNumber.helpText': ['Type the certificate number.', 'Gib die Nummer ein.'],
    },
  },
};

describe('withTranslatedListingNames', () => {
  it('leaves the config alone for English', () => {
    const appConfig = config();
    expect(withTranslatedListingNames(appConfig, null)).toBe(appConfig);
    expect(withTranslatedListingNames(appConfig, { stock: {}, own: { messages: {} } })).toBe(
      appConfig
    );
  });

  it('translates category names, also of subcategories, and keeps the ids', () => {
    const { categoryConfiguration } = withTranslatedListingNames(config(), files);
    expect(categoryConfiguration.key).toBe('categoryLevel');
    expect(categoryConfiguration.categories[0]).toEqual({
      id: 'comics',
      name: 'Comics (de)',
      subcategories: [{ id: 'keys', name: 'Schlüsselhefte' }],
    });
  });

  it('keeps a name in English when Console no longer says the English it was translated from', () => {
    const { categoryConfiguration } = withTranslatedListingNames(config(), files);
    expect(categoryConfiguration.categories[1].name).toBe('Statues');
  });

  it('translates field names, choices and help lines, and keeps option values', () => {
    const [condition, cert] = withTranslatedListingNames(config(), files).listing.listingFields;
    expect(condition.label).toBe('Zustand');
    expect(condition.filterConfig).toEqual({ label: 'Zustand', group: 'secondary' });
    // A page name Console set apart from the field name has no translation: it stays
    expect(condition.showConfig.label).toBe('Item condition');
    expect(condition.saveConfig).toEqual({ label: 'Zustand', isRequired: true });
    expect(condition.enumOptions).toEqual([
      { option: 'new', label: 'Neu / versiegelt' },
      // an empty translation is no translation
      { option: 'fair', label: 'Fair' },
    ]);
    expect(cert.label).toBe('Zertifikatsnummer');
    expect(cert.helpText).toBe('Gib die Nummer ein.');
  });

  it('changes nothing else, and not the config it was given', () => {
    const appConfig = config();
    const result = withTranslatedListingNames(appConfig, files);
    expect(result.marketplaceName).toBe('CapeSwap');
    expect(result.listing.listingTypes).toBe(appConfig.listing.listingTypes);
    expect(appConfig.categoryConfiguration.categories[0].name).toBe('Comics');
    expect(appConfig.listing.listingFields[0].enumOptions[0].label).toBe('New / Sealed');
  });
});
