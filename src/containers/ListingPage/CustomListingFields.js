import React from 'react';

// Utils
import {
  getDetailCustomFieldValue,
  isFieldForCategory,
  isFieldForListingType,
  pickCategoryFields,
  pickCustomFieldProps,
} from '../../util/fieldHelpers.js';

import CustomExtendedDataSection from '../../components/CustomExtendedDataSection/CustomExtendedDataSection.js';

// The listing's categories, as the values saved in its public data (e.g. ['comics'])
const getCurrentCategories = (publicData, categoryConfiguration) => {
  const { key: categoryPrefix, categories: listingCategoriesConfig } = categoryConfiguration;
  const categoriesObj = pickCategoryFields(publicData, categoryPrefix, 1, listingCategoriesConfig);
  return Object.values(categoriesObj);
};

// Fields are shown by default. Set showConfig.displayOnListingPage to false to explicitly hide a field.
const getDisplayableFieldConfigs = listingFieldConfigs =>
  listingFieldConfigs.filter(fieldConfig => fieldConfig.showConfig?.displayOnListingPage !== false);

// The reducer that picks the "detail" fields (schemaType 'enum', 'long', 'boolean' or 'shortText')
// that this listing has a value for.
const createPickExtendedDataFields = ({ publicData, metadata, currentCategories, intl }) => {
  return (filteredConfigs, config) => {
    const { key, schemaType, enumOptions, showConfig = {} } = config;
    const listingType = publicData.listingType;
    const isTargetListingType = isFieldForListingType(listingType, config);
    const isTargetCategory = isFieldForCategory(currentCategories, config);

    const { isDetail, label } = showConfig;
    const publicDataValue = publicData[key];
    const metadataValue = metadata[key];
    const value = publicDataValue != null ? publicDataValue : metadataValue;

    if (isDetail && isTargetListingType && isTargetCategory && typeof value !== 'undefined') {
      const detailValue = getDetailCustomFieldValue(
        enumOptions,
        value,
        schemaType,
        key,
        label,
        intl,
        'ListingPage'
      );

      return detailValue ? filteredConfigs.concat(detailValue) : filteredConfigs;
    }
    return filteredConfigs;
  };
};

/**
 * HeroDrop: the listing's "detail" fields as a plain list, for the "Item details" list of the
 * item page. They are the same fields the template shows under "Details", in Console's order.
 *
 * @param {Object} params
 * @param {Object} params.publicData the listing's public data
 * @param {Object} params.metadata the listing's metadata
 * @param {Array<Object>} params.listingFieldConfigs config.listing.listingFields
 * @param {Object} params.categoryConfiguration config.categoryConfiguration
 * @param {Object} params.intl
 * @returns {Array<{ key: string, label: string, value: any }>} the details the listing has
 */
export const getListingDetails = params => {
  const { publicData, metadata, listingFieldConfigs, categoryConfiguration, intl } = params;
  const currentCategories = getCurrentCategories(publicData, categoryConfiguration);
  const pickExtendedDataFields = createPickExtendedDataFields({
    publicData,
    metadata,
    currentCategories,
    intl,
  });
  return getDisplayableFieldConfigs(listingFieldConfigs).reduce(pickExtendedDataFields, []);
};

/**
 * Renders custom listing fields.
 * - SectionDetails is used if schemaType is 'enum', 'long', or 'boolean'
 * - SectionMultiEnum is used if schemaType is 'multi-enum'
 * - SectionText is used if schemaType is 'text'
 *
 * @param {*} props include publicData, metadata, listingFieldConfigs, categoryConfiguration.
 *   HeroDrop: showDetails={false} leaves the "Details" list out, for a page that shows
 *   the details itself (see getListingDetails above). sectionRootClassName replaces the
 *   root class of the other sections (a long text, a list of options, a video).
 * @returns React.Fragment containing aforementioned components
 */
const CustomListingFields = props => {
  const {
    publicData,
    metadata,
    listingFieldConfigs,
    categoryConfiguration,
    intl,
    showDetails = true,
    sectionRootClassName,
  } = props;

  const currentCategories = getCurrentCategories(publicData, categoryConfiguration);
  const displayableFieldConfigs = getDisplayableFieldConfigs(listingFieldConfigs);

  const isFieldForSelectedCategories = fieldConfig => {
    const isTargetCategory = isFieldForCategory(currentCategories, fieldConfig);
    return isTargetCategory;
  };
  const propsForCustomFields =
    pickCustomFieldProps(
      { publicData, metadata },
      displayableFieldConfigs,
      'listingType',
      isFieldForSelectedCategories
    ) || [];

  // Without fieldConfigs, the "Details" list renders nothing
  const sectionDetailsProps = showDetails
    ? {
        ...props,
        isFieldForCategory: isFieldForSelectedCategories,
        fieldConfigs: displayableFieldConfigs,
        heading: 'ListingPage.detailsTitle',
      }
    : {};

  const pickExtendedDataFields = createPickExtendedDataFields({
    publicData,
    metadata,
    currentCategories,
    intl,
  });

  return (
    <CustomExtendedDataSection
      sectionDetailsProps={sectionDetailsProps}
      propsForCustomFields={propsForCustomFields}
      idPrefix="listingPage"
      pickExtendedDataFields={pickExtendedDataFields}
      rootClassName={sectionRootClassName}
    />
  );
};

export default CustomListingFields;
