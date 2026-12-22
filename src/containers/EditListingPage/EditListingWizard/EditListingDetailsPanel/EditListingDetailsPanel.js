import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

// Import util modules
import { FormattedMessage } from '../../../../util/reactIntl';
import {
  EXTENDED_DATA_SCHEMA_TYPES,
  LISTING_STATE_DRAFT,
  SCHEMA_TYPE_ENUM,
  SCHEMA_TYPE_MULTI_ENUM,
} from '../../../../util/types';
import { LISTING_PAGE_PARAM_TYPE_NEW } from '../../../../util/urlHelpers';
import {
  isFieldForCategory,
  isFieldForListingType,
  pickCategoryFields,
} from '../../../../util/fieldHelpers';
import { isBookingProcessAlias } from '../../../../transactions/transaction';
import { useAiFeatures, buildAiFormValues } from '../../../../util/capeswapAi';

// Import shared components
import { H3, ListingLink } from '../../../../components';
import { useRouteConfiguration } from '../../../../context/routeConfigurationContext';
import { pathByRouteName } from '../../../../util/routes';

// Import modules from this directory
import ErrorMessage from './ErrorMessage';
import EditListingDetailsForm from './EditListingDetailsForm';
import css from './EditListingDetailsPanel.module.css';
// CapeSwap AI: "Snap and list"
import SnapAndList, { EbayImportLink } from '../CapeSwapAi/SnapAndList';
// CapeSwap one-tap tools in the editor
import ListingBetter from '../CapeSwapAi/ListingBetter';
import ConditionTaps from '../CapeSwapAi/ConditionTaps';
import BoxContents from '../CapeSwapAi/BoxContents';
import CategoryPicker from '../CapeSwapAi/CategoryPicker';
import ShopSetupBanner from '../../../../components/CapeSwapShopSetup/ShopSetupBanner';
import { StatusLine, LinkButton } from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';
import {
  readKeptSellForm,
  keepSellForm,
  forgetKeptSellForm,
  hasTypedSomething,
} from '../../../../util/capeswapSellFormKeep';
import { SELL_ANOTHER_PARAM, isSellAnotherCopy } from '../../../../util/capeswapSellAnother';
import { IDENTITY_KEYS } from '../../../../util/capeswapCollection';
import { withoutFirstsFields } from '../../../../util/capeswapFirstsFields';
// CapeSwap trust rebuild (1-7): "What is this item?"
import {
  itemDetailsFromAi,
  itemDetailsInitialValues,
  itemDetailsUpdate,
} from '../../../../util/capeswapRecentSalesCore';
import {
  GRADES,
  gradedGuessOf,
  isSellFormOrderOn,
  withoutSellFormStepFields,
} from '../../../../util/capeswapGrades';
import { useFirsts } from '../../../../util/capeswapFirsts';
import { useFeature22 } from '../../../../util/capeswapFeatures22';
import { withoutOlderShipsField } from '../../../../components/CapeSwapShipsTo/ShipsToField';
// CapeSwap Collector fact tags (22 features, 21)
import {
  factTagsInitialValues,
  factTagsUpdate,
  fieldsForFactTagsForm,
} from '../CapeSwapFactTags/FactTagsFields';
import {
  firstsDetailsInitialValues,
  firstsDetailsUpdate,
} from '../CapeSwapFirsts/FirstsDetailsFields';

/**
 * CapeSwap AI: what is saved in the listing's private data (only the seller and the
 * marketplace owner, in Console, can see it) after the AI filled in fields:
 * where the draft came from, which fields the AI filled, any knockoff signs it saw,
 * and that the seller still has to check condition, flaws and price before publishing.
 *
 * It also keeps what the photos surely show of the item (brand, line, item or set number,
 * edition; only what the AI was sure of), so that once this listing sells, the sale can count
 * towards the CapeSwap value of the same item in people's collections.
 */
const aiPrivateData = (existing, aiFill) => {
  const { notes = {}, suggestion, oneTap = [] } = aiFill || {};
  // CapeSwap trust rebuild (4-1): with the Condition step, Snap and list's grade is kept as a
  // guess for that step to show. The seller picks the grade there.
  const guessedGrade = suggestion?.fields?.condition?.value;
  const conditionGuessMaybe =
    isSellFormOrderOn() && GRADES.includes(guessedGrade) ? { conditionGuess: guessedGrade } : {};
  // CapeSwap one-tap tools (Make my listing better and others) only note what they filled
  const oneTapUsed = [...new Set([...(existing?.oneTapUsed || []), ...oneTap])];
  if (!suggestion) {
    return {
      ...(existing || {}),
      aiFilledFields: [...new Set([...(existing?.aiFilledFields || []), ...Object.keys(notes)])],
      ...(oneTapUsed.length > 0 ? { oneTapUsed } : {}),
    };
  }
  const signs = suggestion.knockoffSigns || [];
  const identity = IDENTITY_KEYS.reduce((found, key) => {
    const guess = suggestion.identified?.[key];
    const value = typeof guess?.value === 'string' ? guess.value.trim().slice(0, 80) : '';
    return guess?.confidence === 'high' && value ? { ...found, [key]: value } : found;
  }, {});
  return {
    ...(existing || {}),
    source: existing?.source || 'snap',
    snapUsed: true,
    aiFilledFields: Object.keys(notes),
    ...(signs.length > 0 ? { knockoffSigns: signs } : {}),
    ...(Object.keys(identity).length > 0 ? { identity } : {}),
    ...(oneTapUsed.length > 0 ? { oneTapUsed } : {}),
    ...conditionGuessMaybe,
    // RR-12: the grade on the slab, for the price step to suggest
    ...gradedGuessOf(suggestion.fields),
    needsReview: true,
  };
};

/**
 * CapeSwap search filters (RR-12): the maker the seller's eBay file named, for the empty maker
 * box of an imported draft. It is saved when the seller goes on from this step.
 *
 * @param {Object?} listing an own listing
 * @returns {{ values: Object, notes: Object }} form values, and the notes for the AI mark
 */
const importedMaker = listing => {
  const { publicData, privateData } = listing?.attributes || {};
  const ai = privateData?.capeswapAi;
  const isOpen = ai?.source === 'ebay' && !publicData?.itemIdentity;
  return isOpen
    ? itemDetailsFromAi(
        { brand: { value: ai.identity?.brand, confidence: 'high' } },
        {},
        publicData?.categoryLevel1
      )
    : { values: {}, notes: {} };
};

/**
 * Get listing configuration. For existing listings, it is stored to publicData.
 * For new listings, the data needs to be figured out from listingTypes configuration.
 *
 * In the latter case, we select first type in the array. However, EditListingDetailsForm component
 * gets 'selectableListingTypes' prop, which it uses to provide a way to make selection,
 * if multiple listing types are available.
 *
 * @param {Array} listingTypes
 * @param {Object} existingListingTypeInfo
 * @returns an object containing mainly information that can be stored to publicData.
 */
const getTransactionInfo = props => {
  const {
    listingTypes = [],
    existingListingTypeInfo = {},
    includeLabel = false,
    preselectedListingType = null,
  } = props;
  const { listingType, transactionProcessAlias, unitType } = existingListingTypeInfo;

  if (listingType && transactionProcessAlias && unitType) {
    // If listing type has already been set, return the existing listing type info.
    return { listingType, transactionProcessAlias, unitType };
  } else if (listingTypes.length === 1 || preselectedListingType) {
    const listingTypeConfig =
      listingTypes.length === 1
        ? listingTypes[0]
        : preselectedListingType
        ? listingTypes.find(conf => conf.listingType === preselectedListingType)
        : {};
    const { listingType: type, label, transactionType } = listingTypeConfig || {};
    if (!type) {
      // If listing type is not found (e.g. preselected listing type is not found among listingTypes),
      // return empty object.
      return {};
    }
    const { alias, unitType: configUnitType } = transactionType;
    const labelMaybe = includeLabel ? { label: label || type } : {};
    return {
      listingType: type,
      transactionProcessAlias: alias,
      unitType: configUnitType,
      ...labelMaybe,
    };
  }
  return {};
};

/**
 * Check if listingType has already been set.
 *
 * If listing type (incl. process & unitType) has been set, we won't allow change to it.
 * It's possible to make it editable, but it becomes somewhat complex to modify following panels,
 * for the different process. (E.g. adjusting stock vs booking availability settings,
 * if process has been changed for existing listing.)
 *
 * @param {Object} publicData JSON-like data stored to listing entity.
 * @returns object literal with to keys: { hasExistingListingType, existingListingTypeInfo }
 */
const hasSetListingType = publicData => {
  const { listingType, transactionProcessAlias, unitType } = publicData;
  const existingListingTypeInfo = { listingType, transactionProcessAlias, unitType };

  return {
    hasExistingListingType: !!listingType && !!transactionProcessAlias && !!unitType,
    existingListingTypeInfo,
  };
};

/**
 * Pick extended data fields from given form data.
 * Picking is based on extended data configuration for the listing and target scope and listing type.
 *
 * This expects submit data to be namespaced (e.g. 'pub_') and it returns the field without that namespace.
 * This function is used when form submit values are restructured for the actual API endpoint.
 *
 * Note: This returns null for those fields that are managed by configuration, but don't match target listing type.
 *       These might exists if provider swaps between listing types before saving the draft listing.
 *
 * @param {Object} data values to look through against listingConfig.js and util/configHelpers.js
 * @param {String} targetScope Check that the scope of extended data the config matches
 * @param {String} targetListingType Check that the extended data is relevant for this listing type.
 * @param {Object} listingFieldConfigs an extended data configurtions for listing fields.
 * @returns Array of picked extended data fields from submitted data.
 */
const pickListingFieldsData = (
  data,
  targetScope,
  targetListingType,
  targetCategories,
  listingFieldConfigs
) => {
  const targetCategoryIds = Object.values(targetCategories);

  return listingFieldConfigs.reduce((fields, fieldConfig) => {
    const { key, scope = 'public', schemaType } = fieldConfig || {};
    const namespacePrefix = scope === 'public' ? `pub_` : `priv_`;
    const namespacedKey = `${namespacePrefix}${key}`;

    const isKnownSchemaType = EXTENDED_DATA_SCHEMA_TYPES.includes(schemaType);
    const isTargetScope = scope === targetScope;
    const isTargetListingType = isFieldForListingType(targetListingType, fieldConfig);
    const isTargetCategory = isFieldForCategory(targetCategoryIds, fieldConfig);

    if (isKnownSchemaType && isTargetScope && isTargetListingType && isTargetCategory) {
      const fieldValue = data[namespacedKey] != null ? data[namespacedKey] : null;
      return { ...fields, [key]: fieldValue };
    } else if (isKnownSchemaType && isTargetScope) {
      // Note: this clears extra custom fields
      // These might exists if provider swaps between listing types before saving the draft listing.
      return { ...fields, [key]: null };
    }
    return fields;
  }, {});
};

/**
 * Pick extended data fields from given extended data of the listing entity.
 * Picking is based on extended data configuration for the listing and target scope and listing type.
 *
 * This returns namespaced (e.g. 'pub_') initial values for the form.
 *
 * @param {Object} data extended data values to look through against listingConfig.js and util/configHelpers.js
 * @param {String} targetScope Check that the scope of extended data the config matches
 * @param {String} targetListingType Check that the extended data is relevant for this listing type.
 * @param {Object} listingFieldConfigs an extended data configurtions for listing fields.
 * @returns Array of picked extended data fields
 */
const initialValuesForListingFields = (
  data,
  targetScope,
  targetListingType,
  targetCategories,
  listingFieldConfigs
) => {
  const targetCategoryIds = Object.values(targetCategories);

  return listingFieldConfigs.reduce((fields, fieldConfig) => {
    const { key, scope = 'public', schemaType, enumOptions } = fieldConfig || {};
    const namespacePrefix = scope === 'public' ? `pub_` : `priv_`;
    const namespacedKey = `${namespacePrefix}${key}`;

    const isKnownSchemaType = EXTENDED_DATA_SCHEMA_TYPES.includes(schemaType);
    const isEnumSchemaType = schemaType === SCHEMA_TYPE_ENUM;
    const shouldHaveValidEnumOptions =
      !isEnumSchemaType ||
      (isEnumSchemaType && !!enumOptions?.find(conf => conf.option === data?.[key]));
    const isTargetScope = scope === targetScope;
    const isTargetListingType = isFieldForListingType(targetListingType, fieldConfig);
    const isTargetCategory = isFieldForCategory(targetCategoryIds, fieldConfig);

    if (
      isKnownSchemaType &&
      isTargetScope &&
      isTargetListingType &&
      isTargetCategory &&
      shouldHaveValidEnumOptions
    ) {
      const fieldValue = data?.[key] != null ? data[key] : null;
      return { ...fields, [namespacedKey]: fieldValue };
    }
    return fields;
  }, {});
};

/**
 * If listing represents something else than a bookable listing, we set availability-plan to seats=0.
 * Note: this is a performance improvement since the API is backwards compatible.
 *
 * @param {string} processAlias selected for this listing
 * @returns availabilityPlan without any seats available for the listing
 */
const setNoAvailabilityForUnbookableListings = processAlias => {
  return isBookingProcessAlias(processAlias)
    ? {}
    : {
        availabilityPlan: {
          type: 'availability-plan/time',
          timezone: 'Etc/UTC',
          entries: [
            // Note: "no entries" is the same as seats=0 for every entry.
            // { dayOfWeek: 'mon', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'tue', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'wed', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'thu', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'fri', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'sat', startTime: '00:00', endTime: '00:00', seats: 0 },
            // { dayOfWeek: 'sun', startTime: '00:00', endTime: '00:00', seats: 0 },
          ],
        },
      };
};

/**
 * Get initialValues for the form. This function includes
 * title, description, listingType, transactionProcessAlias, unitType,
 * and those publicData & privateData fields that are configured through
 * config.listing.listingFields.
 *
 * @param {object} props
 * @param {object} existingListingTypeInfo info saved to listing's publicData
 * @param {object} listingTypes app's configured types (presets for listings)
 * @param {object} listingFields those extended data fields that are part of configurations
 * @returns initialValues object for the form
 */
const getInitialValues = (
  props,
  existingListingTypeInfo,
  listingTypes,
  listingFields,
  listingCategories,
  categoryKey
) => {
  const { description, title, publicData, privateData } = props?.listing?.attributes || {};
  // If details panel is accessed via URL like my.domain.com/l/draft/00000000-0000-0000-0000-000000000000/new/details?listingType=sell-bicycles,
  // we'll pick the preselected listing type from the URL.
  const preselectedListingType = props.locationSearch?.listingType;
  // If listing type has already been set, use it.
  // Otherwise, check if there's a preselected listing type in the URL.
  const listingType = publicData?.listingType || preselectedListingType;

  const nestedCategories = pickCategoryFields(publicData, categoryKey, 1, listingCategories);
  // Initial values for the form
  return {
    title,
    description,
    ...nestedCategories,
    // Transaction type info: listingType, transactionProcessAlias, unitType
    ...getTransactionInfo({ listingTypes, existingListingTypeInfo, preselectedListingType }),
    ...initialValuesForListingFields(
      publicData,
      'public',
      listingType,
      nestedCategories,
      listingFields
    ),
    ...initialValuesForListingFields(
      privateData,
      'private',
      listingType,
      nestedCategories,
      listingFields
    ),
    // CapeSwap 20 Firsts: "I have this item in hand" (8)
    ...firstsDetailsInitialValues(publicData),
    // CapeSwap trust rebuild (1-7): "What is this item?"
    ...itemDetailsInitialValues(publicData),
    ...importedMaker(props?.listing).values,
    // CapeSwap Collector fact tags (22 features, 21)
    ...factTagsInitialValues(publicData),
  };
};

/**
 * The EditListingDetailsPanel component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {propTypes.ownListing} props.listing - The listing object
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {Function} props.onSubmit - The submit function
 * @param {Function} props.onListingTypeChange - The listing type change function
 * @param {string} props.submitButtonText - The submit button text
 * @param {boolean} props.panelUpdated - Whether the panel is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Object} props.errors - The errors object
 * @param {Object} props.config - The config object
 * @returns {JSX.Element}
 */
const EditListingDetailsPanel = props => {
  const routeConfiguration = useRouteConfiguration();
  const {
    className,
    rootClassName,
    params: pathParams,
    locationSearch,
    listing,
    disabled,
    ready,
    onSubmit,
    onListingTypeChange,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors,
    config,
    updatePageTitle: UpdatePageTitle,
    intl,
    onImageUpload,
    listingImageConfig,
  } = props;

  // CapeSwap AI: Snap and list
  const aiFeatures = useAiFeatures();
  const [aiFill, setAiFill] = useState(null); // { values, notes, suggestion, version }
  const [snapImages, setSnapImages] = useState([]);
  const [snapUploading, setSnapUploading] = useState(false);
  const latestValues = useRef(null);
  // CapeSwap one-tap tools: public data saved with the listing that isn't a Console field
  // (the condition answers and line, the box contents)
  const [extraPublicData, setExtraPublicData] = useState({});

  const classes = classNames(rootClassName || css.root, className);
  const { publicData, state } = listing?.attributes || {};
  const listingTypes = config.listing.listingTypes;
  // CapeSwap 20 Firsts: fields the Firsts steps draw themselves are left out here, so they
  // never show twice and saving this step never wipes them (util/capeswapFirstsFields.js)
  // CapeSwap Ships to my country (22 features, 12): "Ships to" in the delivery step replaces the
  // older yes or no field, so that one is not asked here
  const shipsToOn = useFeature22('shipsTo');
  // CapeSwap Collector fact tags (22 features, 21): Key issue, Retired, Exclusive, Chase and
  // Variant cover are ticked in one group, so the older fields don't ask them a second time
  const factTagsOn = useFeature22('factTags');
  // CapeSwap trust rebuild (4-1): the grade, Box, Contents and Flaws (Condition step) and the
  // graded fields (price step) have steps of their own, so they are left out here too
  const sellFormOrder = isSellFormOrderOn();
  const listingFields = fieldsForFactTagsForm(
    withoutOlderShipsField(
      withoutSellFormStepFields(withoutFirstsFields(config.listing.listingFields)),
      shipsToOn
    ),
    factTagsOn
  );
  const firstsSwitches = useFirsts();
  const listingCategories = config.categoryConfiguration.categories;
  const categoryKey = config.categoryConfiguration.key;

  const { hasExistingListingType, existingListingTypeInfo } = hasSetListingType(publicData);
  const hasValidExistingListingType =
    hasExistingListingType &&
    !!listingTypes.find(conf => {
      const listinTypesMatch = conf.listingType === existingListingTypeInfo.listingType;
      const unitTypesMatch = conf.transactionType?.unitType === existingListingTypeInfo.unitType;
      return listinTypesMatch && unitTypesMatch;
    });

  const validPreselectedListingType =
    pathParams?.type === LISTING_PAGE_PARAM_TYPE_NEW && !!locationSearch?.listingType
      ? listingTypes.find(conf => conf.listingType === locationSearch.listingType)
      : null;

  // Call onListingTypeChange with validPreselectedListingType id-string on initialization.
  // The call selects the correct wizard tabs for the preselected listing type.
  // Note: it's only called if listing type is not already saved to publicData.
  useEffect(() => {
    if (!hasExistingListingType && validPreselectedListingType && onListingTypeChange) {
      onListingTypeChange(validPreselectedListingType);
    }
  }, []);

  const initialValues = getInitialValues(
    props,
    existingListingTypeInfo,
    listingTypes,
    listingFields,
    listingCategories,
    categoryKey
  );

  // User friction #38: until the first "Next" saves a new listing as a draft, what the seller
  // types is kept in this browser, so a refresh, Back or signing out doesn't lose it. A copy made
  // with Sell another one starts from the copied listing instead.
  const currentUserId = useSelector(state => state.user?.currentUser?.id?.uuid);
  const keepOn =
    !listing?.id && !isSellAnotherCopy(listing) && !locationSearch?.[SELL_ANOTHER_PARAM];
  const [kept, setKept] = useState(null);
  // Changes are written only after the check for a kept copy, so the form's first, empty values
  // never replace it
  const keepArmed = useRef(false);
  useEffect(() => {
    if (!keepOn || !currentUserId) {
      return;
    }
    const keptValues = readKeptSellForm(currentUserId);
    const typedAlready = hasTypedSomething(latestValues.current, initialValues);
    if (keptValues && !typedAlready) {
      latestValues.current = { ...initialValues, ...keptValues };
      setKept(keptValues);
    }
    keepArmed.current = true;
  }, [keepOn, currentUserId]);
  const startOver = () => {
    forgetKeptSellForm(currentUserId);
    latestValues.current = null;
    setKept(null);
  };

  const noListingTypesSet = listingTypes?.length === 0;
  const hasListingTypesSet = listingTypes?.length > 0;
  const canShowEditListingDetailsForm =
    hasListingTypesSet && (!hasExistingListingType || hasValidExistingListingType);
  const isPublished = listing?.id && state !== LISTING_STATE_DRAFT;

  // CapeSwap AI: Snap and list shows on a listing that isn't published and has no photos yet.
  // On a draft from the eBay import it only fills what is still empty ("gaps").
  const existingAiMeta = listing?.attributes?.privateData?.capeswapAi;
  const hasPhotos = (listing?.images || []).length > 0;
  const showSnap = aiFeatures.snap && !isPublished && !hasPhotos && !!onImageUpload;
  // A copy made with Sell another one keeps what it copied too
  const isCopy = isSellAnotherCopy(listing) || !!locationSearch?.[SELL_ANOTHER_PARAM];
  const snapMode = existingAiMeta?.source === 'ebay' || isCopy ? 'gaps' : 'new';
  // "Import your listings" is offered when a seller starts a new listing
  const showImportLink = aiFeatures.import && !listing?.id && !!canShowEditListingDetailsForm;

  const handleAiFill = suggestion => {
    const filled = buildAiFormValues({
      suggestion,
      currentValues: latestValues.current || initialValues,
      categoryKey,
      categories: listingCategories,
      listingFields,
    });
    // CapeSwap trust rebuild (1-7): what the AI read off the item, into "What is this item?"
    const fromAi = itemDetailsFromAi(
      suggestion?.identified,
      filled.values,
      filled.values[`${categoryKey}1`]
    );
    const values = { ...filled.values, ...fromAi.values };
    const notes = { ...filled.notes, ...fromAi.notes };
    setAiFill(prev => ({
      values,
      notes: { ...(prev?.notes || {}), ...notes },
      suggestion,
      version: (prev?.version || 0) + 1,
    }));
    return Object.keys(notes).length;
  };

  // CapeSwap one-tap tools: what the form holds now, and a way to fill some of it in. The form
  // starts again from the new values (like Snap and list), and filled fields get the AI mark.
  const currentFormValues = () => latestValues.current || (aiFill ? aiFill.values : initialValues);
  const formValuesForAi = () => {
    const v = currentFormValues() || {};
    const fields = (listingFields || [])
      .filter(f => (f.scope || 'public') === 'public')
      .reduce((all, f) => {
        const value = v[`pub_${f.key}`];
        return value == null || value === '' ? all : { ...all, [f.key]: value };
      }, {});
    return {
      title: v.title || '',
      description: v.description || '',
      listingType: v.listingType || null,
      categories: [1, 2, 3].map(i => v[`${categoryKey}${i}`]).filter(Boolean),
      fields,
    };
  };
  // What the item is (brand, line, item or set number, edition): from Console fields when they
  // exist, otherwise from what Snap and list read surely from the photos
  const identityForBox = () => {
    const v = currentFormValues() || {};
    const snapIdentity = existingAiMeta?.identity || {};
    return IDENTITY_KEYS.reduce((found, key) => {
      const value = v[`pub_${key}`] || snapIdentity[key];
      return typeof value === 'string' && value.trim() ? { ...found, [key]: value.trim() } : found;
    }, {});
  };
  const applyOneTap = feature => (changes, notes = {}, publicData = null) => {
    if (publicData) {
      // A key that is a Console field goes through the form; the rest is saved as it is
      const formChanges = {};
      const extra = {};
      Object.entries(publicData).forEach(([key, value]) => {
        if ((listingFields || []).some(f => f.key === key && (f.scope || 'public') === 'public')) {
          formChanges[`pub_${key}`] = value;
        } else {
          extra[key] = value;
        }
      });
      setExtraPublicData(prev => ({ ...prev, ...extra }));
      Object.assign(changes, formChanges);
    }
    const values = { ...currentFormValues(), ...changes };
    latestValues.current = values;
    setAiFill(prev => ({
      values,
      notes: { ...(prev?.notes || {}), ...notes },
      suggestion: prev?.suggestion,
      oneTap: [...new Set([...(prev?.oneTap || []), feature])],
      version: (prev?.version || 0) + 1,
    }));
  };

  const panelHeadingProps = isPublished
    ? {
        id: 'EditListingDetailsPanel.title',
        values: { listingTitle: <ListingLink listing={listing} />, lineBreak: <br /> },
        messageProps: { listingTitle: listing.attributes.title },
      }
    : {
        id: 'EditListingDetailsPanel.createListingTitle',
        values: { lineBreak: <br /> },
        messageProps: {},
      };

  return (
    <main className={classes}>
      <UpdatePageTitle
        panelHeading={intl.formatMessage(
          { id: panelHeadingProps.id },
          { ...panelHeadingProps.messageProps }
        )}
      />
      <H3 as="h1">
        <FormattedMessage id={panelHeadingProps.id} values={{ ...panelHeadingProps.values }} />
      </H3>

      {/* "What you can't sell" (fix #39), in a new tab so the listing isn't lost. A plain link:
          NamedLink doesn't pass on target or aria-label. */}
      <p className={css.prohibitedLink}>
        <a
          href={pathByRouteName('ProhibitedItemsPage', routeConfiguration)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={intl.formatMessage({ id: 'HeroDrop.prohibitedItems.editorLinkLabel' })}
        >
          <FormattedMessage id="HeroDrop.prohibitedItems.editorLink" />
        </a>
      </p>

      {!listing?.id ? (
        // Shop set up in 1 minute, before a new seller's first listing (skippable)
        <ShopSetupBanner />
      ) : null}

      {kept && !aiFill ? (
        <div className={css.copyNote}>
          <StatusLine>
            <FormattedMessage id="HeroDrop.sellForm.keptNotice" />
          </StatusLine>
          <LinkButton type="button" onClick={startOver}>
            <FormattedMessage id="HeroDrop.sellForm.startOver" />
          </LinkButton>
        </div>
      ) : null}

      {isCopy && !isPublished && !hasPhotos ? (
        // Sell another one: a copy has no photos, condition or quantity of its own yet
        <div className={css.copyNote} role="status">
          <StatusLine>
            <FormattedMessage id="HeroDrop.sellAnother.copyNote" />
          </StatusLine>
        </div>
      ) : null}

      {canShowEditListingDetailsForm && showSnap ? (
        <SnapAndList
          mode={snapMode}
          showImportLink={showImportLink}
          onImageUpload={onImageUpload}
          listingImageConfig={listingImageConfig}
          onFill={handleAiFill}
          onPhotosChange={(images, uploading) => {
            setSnapImages(images);
            setSnapUploading(uploading);
          }}
        />
      ) : showImportLink ? (
        <EbayImportLink standalone />
      ) : null}

      {canShowEditListingDetailsForm &&
      (aiFeatures.categoryPicker ||
        aiFeatures.listingBetter ||
        (aiFeatures.condition && !sellFormOrder) ||
        aiFeatures.boxContents) ? (
        <div className={css.oneTapTools}>
          {aiFeatures.categoryPicker ? (
            <CategoryPicker
              getTitle={() => currentFormValues()?.title || ''}
              onApply={({ categoryPath, universe }) => {
                // The chosen path, and nothing left over from a deeper earlier choice
                const changes = {};
                const notes = {};
                [1, 2, 3].forEach(i => {
                  const id = categoryPath[i - 1];
                  changes[`${categoryKey}${i}`] = id || undefined;
                  if (id) {
                    notes[`${categoryKey}${i}`] = { value: id, confidence: 'high' };
                  }
                });
                if (universe && (listingFields || []).some(f => f.key === 'universe')) {
                  changes.pub_universe = universe;
                  notes.pub_universe = { value: universe, confidence: 'high' };
                }
                applyOneTap('categoryPicker')(changes, notes);
              }}
            />
          ) : null}
          {aiFeatures.listingBetter ? (
            <ListingBetter
              listingId={listing?.id?.uuid}
              getValues={formValuesForAi}
              onApply={applyOneTap('listingBetter')}
              listingFields={listingFields}
            />
          ) : null}
          {/* With the sell form order (4-1) the Condition step asks these, with the same AI */}
          {aiFeatures.condition && !sellFormOrder ? (
            <ConditionTaps
              saved={listing?.attributes?.publicData || {}}
              getTitle={() => currentFormValues()?.title || ''}
              getCondition={() => currentFormValues()?.pub_condition || null}
              conditionField={(listingFields || []).find(f => f.key === 'condition')}
              onApply={({ condition, line, answers }) => {
                const changes = condition ? { pub_condition: condition } : {};
                const notes = condition
                  ? { pub_condition: { value: condition, confidence: 'high' } }
                  : {};
                applyOneTap('condition')(changes, notes, { ...answers, conditionNote: line });
              }}
            />
          ) : null}
          {aiFeatures.boxContents ? (
            <BoxContents
              identity={identityForBox()}
              getTitle={() => currentFormValues()?.title || ''}
              saved={listing?.attributes?.publicData?.boxContents}
              onApply={boxContentsValue =>
                applyOneTap('boxContents')({}, {}, { boxContents: boxContentsValue })
              }
            />
          ) : null}
        </div>
      ) : null}

      {canShowEditListingDetailsForm ? (
        <EditListingDetailsForm
          // A new key after the AI fills in fields, so the form starts again from those values
          key={aiFill ? `ai-${aiFill.version}` : kept ? 'kept' : 'form'}
          className={css.form}
          initialValues={
            aiFill ? aiFill.values : kept ? { ...initialValues, ...kept } : initialValues
          }
          aiNotes={{ ...importedMaker(listing).notes, ...aiFill?.notes }}
          onValuesChange={values => {
            latestValues.current = values;
            if (keepOn && keepArmed.current) {
              keepSellForm(currentUserId, values, initialValues);
            }
          }}
          saveActionMsg={submitButtonText}
          onSubmit={values => {
            const {
              title,
              description,
              listingType,
              transactionProcessAlias,
              unitType,
              ...rest
            } = values;

            const nestedCategories = pickCategoryFields(rest, categoryKey, 1, listingCategories);
            // Remove old categories by explicitly saving null for them.
            const cleanedNestedCategories = {
              ...[1, 2, 3].reduce((a, i) => ({ ...a, [`${categoryKey}${i}`]: null }), {}),
              ...nestedCategories,
            };
            const publicListingFields = pickListingFieldsData(
              rest,
              'public',
              listingType,
              nestedCategories,
              listingFields
            );
            const privateListingFields = pickListingFieldsData(
              rest,
              'private',
              listingType,
              nestedCategories,
              listingFields
            );
            // CapeSwap AI: attach the Snap and list photos, and note what the AI filled in
            const aiImagesMaybe =
              snapImages.length > 0 ? { images: [...(listing?.images || []), ...snapImages] } : {};
            const aiPrivateDataMaybe = aiFill
              ? { capeswapAi: aiPrivateData(existingAiMeta, aiFill) }
              : {};

            // New values for listing attributes
            const updateValues = {
              title: title.trim(),
              description,
              publicData: {
                listingType,
                transactionProcessAlias,
                unitType,
                // CapeSwap one-tap answers (condition, box contents); Console fields win
                ...extraPublicData,
                ...cleanedNestedCategories,
                ...publicListingFields,
                // CapeSwap 20 Firsts: "I have this item in hand" (8)
                ...firstsDetailsUpdate(values, firstsSwitches),
                // CapeSwap trust rebuild (1-7): "What is this item?" and the item number
                ...itemDetailsUpdate(values, nestedCategories[`${categoryKey}1`]),
                // CapeSwap Collector fact tags (22 features, 21), with the older fields in step
                ...factTagsUpdate(values, factTagsOn, {
                  listingFields: config.listing.listingFields,
                  listingType,
                  categories: nestedCategories,
                  fieldValues: publicListingFields,
                }),
              },
              privateData: { ...privateListingFields, ...aiPrivateDataMaybe },
              ...setNoAvailabilityForUnbookableListings(transactionProcessAlias),
              ...aiImagesMaybe,
            };

            // The draft is being saved, so the browser's copy isn't needed any more
            if (keepOn) {
              forgetKeptSellForm(currentUserId);
            }
            onSubmit(updateValues);
          }}
          selectableListingTypes={listingTypes.map(conf =>
            getTransactionInfo({
              listingTypes: [conf],
              existingListingTypeInfo: {},
              includeLabel: true,
            })
          )}
          hasPredefinedListingType={hasExistingListingType || !!validPreselectedListingType}
          selectableCategories={listingCategories}
          pickSelectedCategories={values =>
            pickCategoryFields(values, categoryKey, 1, listingCategories)
          }
          categoryPrefix={categoryKey}
          onListingTypeChange={onListingTypeChange}
          listingFieldsConfig={listingFields}
          capeswapListingId={listing?.id?.uuid}
          listingCurrency={listing?.attributes?.price?.currency}
          marketplaceCurrency={config.currency}
          marketplaceName={config.marketplaceName}
          // Wait for the Snap and list photos to finish uploading before saving
          disabled={disabled || snapUploading}
          ready={ready}
          updated={panelUpdated}
          updateInProgress={updateInProgress}
          fetchErrors={errors}
          autoFocus
        />
      ) : (
        <ErrorMessage
          marketplaceName={config.marketplaceName}
          noListingTypesSet={noListingTypesSet}
          invalidExistingListingType={!hasValidExistingListingType}
        />
      )}
    </main>
  );
};

export default EditListingDetailsPanel;
