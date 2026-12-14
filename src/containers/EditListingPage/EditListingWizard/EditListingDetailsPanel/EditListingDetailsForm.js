import React, { useState, useEffect } from 'react';
import isEqual from 'lodash/isEqual';
import { Field, Form as FinalForm, FormSpy } from 'react-final-form';
import arrayMutators from 'final-form-arrays';
import classNames from 'classnames';

// Import util modules
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { displayDescription } from '../../../../util/configHelpers.js';
import { useConfiguration } from '../../../../context/configurationContext.js';
import { EXTENDED_DATA_SCHEMA_TYPES, propTypes } from '../../../../util/types';
import {
  isFieldForCategory,
  isFieldForListingType,
  isValidCurrencyForTransactionProcess,
} from '../../../../util/fieldHelpers';
import { maxLength, required, composeValidators } from '../../../../util/validators';

// Import shared components
import {
  Form,
  Button,
  FieldSelect,
  FieldTextInput,
  Heading,
  CustomExtendedDataField,
  MissingFieldsNote,
} from '../../../../components';
// Import modules from this directory
import css from './EditListingDetailsForm.module.css';
// CapeSwap AI: marks fields the AI filled in
import { aiLabel } from '../CapeSwapAi/AiSuggestionMark';
// CapeSwap 20 Firsts: In-Hand Promise (8)
import { FirstsDetailsFields, usePreorderWordsCheck } from '../CapeSwapFirsts/FirstsDetailsFields';
import { FactTagsFields } from '../CapeSwapFactTags/FactTagsFields';
import GradingGuideLink from '../../../../components/CapeSwapTrust/GradingGuideLink';
// CapeSwap trust rebuild (1-7): "What is this item?"
import ItemDetailsFields, { asksItemDetails } from '../CapeSwapItemDetails/ItemDetailsFields';

const TITLE_MAX_LENGTH = 60;

// Show various error messages
const ErrorMessage = props => {
  const { fetchErrors } = props;
  const { updateListingError, createListingDraftError, showListingsError } = fetchErrors || {};
  const errorMessage = updateListingError ? (
    <FormattedMessage id="EditListingDetailsForm.updateFailed" />
  ) : createListingDraftError ? (
    <FormattedMessage id="EditListingDetailsForm.createListingDraftError" />
  ) : showListingsError ? (
    <FormattedMessage id="EditListingDetailsForm.showListingFailed" />
  ) : null;

  if (errorMessage) {
    return <p className={css.error}>{errorMessage}</p>;
  }
  return null;
};

// Hidden input field
const FieldHidden = props => {
  const { name } = props;
  return (
    <Field id={name} name={name} type="hidden" className={css.unitTypeHidden}>
      {fieldRenderProps => <input {...fieldRenderProps?.input} />}
    </Field>
  );
};

// Field component that either allows selecting listing type (if multiple types are available)
// or just renders hidden fields:
// - listingType              Set of predefined configurations for each listing type
// - transactionProcessAlias  Initiate correct transaction against Marketplace API
// - unitType                 Main use case: pricing unit
const FieldSelectListingType = props => {
  const {
    name,
    listingTypes,
    hasPredefinedListingType,
    onListingTypeChange,
    formApi,
    formId,
    intl,
  } = props;
  const hasMultipleListingTypes = listingTypes?.length > 1;

  const handleOnChange = value => {
    const selectedListingType = listingTypes.find(config => config.listingType === value);
    formApi.change('transactionProcessAlias', selectedListingType.transactionProcessAlias);
    formApi.change('unitType', selectedListingType.unitType);

    if (onListingTypeChange) {
      onListingTypeChange(selectedListingType);
    }
  };
  const getListingTypeLabel = listingType => {
    const listingTypeConfig = listingTypes.find(config => config.listingType === listingType);
    return listingTypeConfig ? listingTypeConfig.label : listingType;
  };

  return hasMultipleListingTypes && !hasPredefinedListingType ? (
    <>
      <FieldSelect
        id={formId ? `${formId}.${name}` : name}
        name={name}
        className={css.listingTypeSelect}
        label={intl.formatMessage({ id: 'EditListingDetailsForm.listingTypeLabel' })}
        validate={required(
          intl.formatMessage({ id: 'EditListingDetailsForm.listingTypeRequired' })
        )}
        onChange={handleOnChange}
      >
        <option disabled value="">
          {intl.formatMessage({ id: 'EditListingDetailsForm.listingTypePlaceholder' })}
        </option>
        {listingTypes.map(config => {
          const type = config.listingType;
          return (
            <option key={type} value={type}>
              {config.label}
            </option>
          );
        })}
      </FieldSelect>
      <FieldHidden name="transactionProcessAlias" />
      <FieldHidden name="unitType" />
    </>
  ) : hasMultipleListingTypes && hasPredefinedListingType ? (
    <div className={css.listingTypeSelect}>
      <Heading as="h5" rootClassName={css.selectedLabel}>
        {intl.formatMessage({ id: 'EditListingDetailsForm.listingTypeLabel' })}
      </Heading>
      <p className={css.selectedValue}>{getListingTypeLabel(formApi.getFieldState(name)?.value)}</p>
      <FieldHidden name={name} />
      <FieldHidden name="transactionProcessAlias" />
      <FieldHidden name="unitType" />
    </div>
  ) : (
    <>
      <FieldHidden name={name} />
      <FieldHidden name="transactionProcessAlias" />
      <FieldHidden name="unitType" />
    </>
  );
};

// Finds the correct subcategory within the given categories array based on the provided categoryIdToFind.
const findCategoryConfig = (categories, categoryIdToFind) => {
  return categories?.find(category => category.id === categoryIdToFind);
};

/**
 * Recursively render subcategory field inputs if there are subcategories available.
 * This function calls itself with updated props to render nested category fields.
 * The select field is used for choosing a category or subcategory.
 */
const CategoryField = props => {
  const {
    currentCategoryOptions,
    level,
    values,
    prefix,
    handleCategoryChange,
    intl,
    labelFor = label => label,
  } = props;

  const currentCategoryKey = `${prefix}${level}`;

  const categoryConfig = findCategoryConfig(currentCategoryOptions, values[`${prefix}${level}`]);

  return (
    <>
      {currentCategoryOptions ? (
        <FieldSelect
          key={currentCategoryKey}
          id={currentCategoryKey}
          name={currentCategoryKey}
          className={css.listingTypeSelect}
          onChange={event => handleCategoryChange(event, level, currentCategoryOptions)}
          label={labelFor(
            intl.formatMessage(
              { id: 'EditListingDetailsForm.categoryLabel' },
              { categoryLevel: currentCategoryKey }
            ),
            currentCategoryKey
          )}
          validate={required(
            intl.formatMessage(
              { id: 'EditListingDetailsForm.categoryRequired' },
              { categoryLevel: currentCategoryKey }
            )
          )}
        >
          <option disabled value="">
            {intl.formatMessage(
              { id: 'EditListingDetailsForm.categoryPlaceholder' },
              { categoryLevel: currentCategoryKey }
            )}
          </option>

          {currentCategoryOptions.map(option => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </FieldSelect>
      ) : null}

      {categoryConfig?.subcategories?.length > 0 ? (
        <CategoryField
          currentCategoryOptions={categoryConfig.subcategories}
          level={level + 1}
          values={values}
          prefix={prefix}
          handleCategoryChange={handleCategoryChange}
          intl={intl}
          labelFor={labelFor}
        />
      ) : null}
    </>
  );
};

const FieldSelectCategory = props => {
  useEffect(() => {
    checkIfInitialValuesExist();
  }, []);

  const {
    prefix,
    listingCategories,
    formApi,
    intl,
    setAllCategoriesChosen,
    values,
    labelFor,
  } = props;

  // Counts the number of selected categories in the form values based on the given prefix.
  const countSelectedCategories = () => {
    return Object.keys(values).filter(key => key.startsWith(prefix)).length;
  };

  // Checks if initial values exist for categories and sets the state accordingly.
  // If initial values exist, it sets `allCategoriesChosen` state to true; otherwise, it sets it to false
  const checkIfInitialValuesExist = () => {
    const count = countSelectedCategories(values, prefix);
    setAllCategoriesChosen(count > 0);
  };

  // If a parent category changes, clear all child category values
  const handleCategoryChange = (category, level, currentCategoryOptions) => {
    const selectedCatLenght = countSelectedCategories();
    if (level < selectedCatLenght) {
      for (let i = selectedCatLenght; i > level; i--) {
        formApi.change(`${prefix}${i}`, null);
      }
    }
    const categoryConfig = findCategoryConfig(currentCategoryOptions, category).subcategories;
    setAllCategoriesChosen(!categoryConfig || categoryConfig.length === 0);
  };

  return (
    <CategoryField
      currentCategoryOptions={listingCategories}
      level={1}
      values={values}
      prefix={prefix}
      handleCategoryChange={handleCategoryChange}
      intl={intl}
      labelFor={labelFor}
    />
  );
};

// Add collect data for listing fields (both publicData and privateData) based on configuration
// Quick list (fix #28): does a listing field have an answer in the form?
const hasAnswer = value =>
  Array.isArray(value) ? value.length > 0 : value != null && `${value}`.trim() !== '';

const AddListingFields = props => {
  const {
    listingType,
    listingFieldsConfig,
    selectedCategories,
    formId,
    intl,
    labelFor = label => label,
    values = {},
    // CapeSwap trust rebuild (2-2): something to show right under a field, by its form name
    afterField = {},
  } = props;
  const targetCategoryIds = Object.values(selectedCategories);

  const fields = listingFieldsConfig.reduce((pickedFields, fieldConfig) => {
    const { key, schemaType, scope } = fieldConfig || {};
    const namespacedKey = scope === 'public' ? `pub_${key}` : `priv_${key}`;

    const isKnownSchemaType = EXTENDED_DATA_SCHEMA_TYPES.includes(schemaType);
    const isProviderScope = ['public', 'private'].includes(scope);
    const isTargetListingType = isFieldForListingType(listingType, fieldConfig);
    const isTargetCategory = isFieldForCategory(targetCategoryIds, fieldConfig);

    return isKnownSchemaType && isProviderScope && isTargetListingType && isTargetCategory
      ? [
          ...pickedFields,
          {
            name: namespacedKey,
            isRequired: !!fieldConfig?.saveConfig?.isRequired,
            element: (
              <React.Fragment key={namespacedKey}>
                <CustomExtendedDataField
                  name={namespacedKey}
                  fieldConfig={withLabel(
                    fieldConfig,
                    labelFor(fieldConfig?.saveConfig?.label || fieldConfig?.label, namespacedKey)
                  )}
                  defaultRequiredMessage={intl.formatMessage({
                    id: 'EditListingDetailsForm.defaultRequiredMessage',
                  })}
                  formId={formId}
                />
                {afterField[namespacedKey] || null}
              </React.Fragment>
            ),
          },
        ]
      : pickedFields;
  }, []);

  // Quick list (fix #28): the fields Console marks as required stay in view. The rest are
  // under "More details (optional)", open when one of them already has an answer.
  const required = fields.filter(f => f.isRequired);
  const optional = fields.filter(f => !f.isRequired);
  const filled = optional.filter(f => hasAnswer(values[f.name])).length;

  return (
    <>
      {required.map(f => f.element)}
      {optional.length > 0 ? (
        <MoreDetails filled={filled} intl={intl}>
          {optional.map(f => f.element)}
        </MoreDetails>
      ) : null}
    </>
  );
};

// "More details (optional)": a disclosure that starts open when something in it is filled in
const MoreDetails = props => {
  const { filled, intl, children } = props;
  const [startOpen] = useState(filled > 0);
  return (
    <details className={css.moreDetails} open={startOpen || undefined}>
      <summary className={css.moreDetailsSummary}>
        {intl.formatMessage({ id: 'HeroDrop.quickList.moreDetails' }, { filled })}
      </summary>
      <div className={css.moreDetailsBody}>{children}</div>
    </details>
  );
};

// CapeSwap AI: the field's config with another label (the same label plus the AI mark)
const withLabel = (fieldConfig, label) =>
  label === (fieldConfig?.saveConfig?.label || fieldConfig?.label)
    ? fieldConfig
    : { ...fieldConfig, saveConfig: { ...fieldConfig?.saveConfig, label } };

// Return configuration for given listingType
const getListingTypeConfig = (config, listingType) => {
  return config.listing.listingTypes?.find(config => config.listingType === listingType);
};

/**
 * Form that asks title, description, transaction process and unit type for pricing
 * In addition, it asks about custom fields according to marketplace-custom-config.js
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.formId] - The form id
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {boolean} props.updated - Whether the form is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Object} props.fetchErrors - The fetch errors object
 * @param {propTypes.error} [props.fetchErrors.createListingDraftError] - The create listing draft error
 * @param {propTypes.error} [props.fetchErrors.showListingsError] - The show listings error
 * @param {propTypes.error} [props.fetchErrors.updateListingError] - The update listing error
 * @param {Function} props.pickSelectedCategories - The pick selected categories function
 * @param {Array<Object>} props.selectableListingTypes - The selectable listing types
 * @param {boolean} props.hasPredefinedListingType - Whether the listing type is already saved or predefined through URL
 * @param {propTypes.listingFields} props.listingFieldsConfig - The listing fields config
 * @param {string} props.listingCurrency - The listing currency
 * @param {string} props.saveActionMsg - The save action message
 * @param {boolean} [props.autoFocus] - Whether the form should autofocus
 * @param {Function} props.onListingTypeChange - The listing type change function
 * @param {Function} props.onSubmit - The submit function
 * @returns {JSX.Element}
 */
const EditListingDetailsForm = props => (
  <FinalForm
    // User friction #38: starting values are compared by what they hold. The page draws again
    // when its address changes (opening the phone menu adds ?mobilemenu=open), and new but equal
    // starting values used to reset the form and wipe what the seller had typed.
    initialValuesEqual={isEqual}
    {...props}
    mutators={{ ...arrayMutators }}
    render={formRenderProps => {
      const {
        autoFocus,
        className,
        disabled,
        ready,
        formId = 'EditListingDetailsForm',
        form: formApi,
        handleSubmit,
        onListingTypeChange,
        invalid,
        pristine,
        marketplaceCurrency,
        marketplaceName,
        selectableListingTypes,
        selectableCategories,
        hasPredefinedListingType = false,
        pickSelectedCategories,
        categoryPrefix,
        saveActionMsg,
        updated,
        updateInProgress,
        fetchErrors,
        listingFieldsConfig = [],
        capeswapListingId,
        listingCurrency,
        values,
        aiNotes,
        onValuesChange,
      } = formRenderProps;

      const intl = useIntl();
      const { listingType, transactionProcessAlias, unitType } = values;
      const [allCategoriesChosen, setAllCategoriesChosen] = useState(false);

      const titleRequiredMessage = intl.formatMessage({
        id: 'EditListingDetailsForm.titleRequired',
      });
      const maxLengthMessage = intl.formatMessage(
        { id: 'EditListingDetailsForm.maxLength' },
        {
          maxLength: TITLE_MAX_LENGTH,
        }
      );

      // Determine the currency to validate:
      // - If editing an existing listing, use the listing's currency.
      // - If creating a new listing, fall back to the default marketplace currency.
      const currencyToCheck = listingCurrency || marketplaceCurrency;

      // Verify if the selected listing type's transaction process supports the chosen currency.
      // This checks compatibility between the transaction process
      // and the marketplace or listing currency.
      const isCompatibleCurrency = isValidCurrencyForTransactionProcess(
        transactionProcessAlias,
        currencyToCheck
      );

      const maxLength60Message = maxLength(maxLengthMessage, TITLE_MAX_LENGTH);
      // CapeSwap In-Hand Promise (8): no "preorder" or "coming soon" in the title or description
      const preorderCheck = usePreorderWordsCheck(intl);

      const hasCategories = selectableCategories && selectableCategories.length > 0;
      const showCategories = listingType && hasCategories;

      const showTitle = hasCategories ? allCategoriesChosen : listingType;

      const config = useConfiguration();
      const listingTypeConfig = getListingTypeConfig(config, listingType);
      const showDescriptionMaybe = displayDescription(listingTypeConfig);
      const showDescription = hasCategories
        ? allCategoriesChosen && showDescriptionMaybe
        : showDescriptionMaybe;

      const showListingFields = hasCategories ? allCategoriesChosen : listingType;

      // CapeSwap AI: adds "AI suggestion" to the label of each field the AI filled in
      const labelFor = aiLabel(aiNotes, values);

      // CapeSwap trust rebuild (1-7): "What is this item?" for the chosen top category. It asks
      // the Console field "Item or set number" itself, so that field isn't asked twice.
      const topCategoryId = pickSelectedCategories(values)?.[`${categoryPrefix}1`];
      const askItemDetails = asksItemDetails(topCategoryId);
      const itemNumberConfig = listingFieldsConfig.find(f => f?.key === 'itemNumber');
      const shownListingFields = askItemDetails
        ? listingFieldsConfig.filter(f => f?.key !== 'itemNumber')
        : listingFieldsConfig;

      const classes = classNames(css.root, className);
      const submitReady = (updated && pristine) || ready;
      const submitInProgress = updateInProgress;
      const hasMandatoryListingTypeData = listingType && transactionProcessAlias && unitType;
      const submitDisabled =
        invalid ||
        disabled ||
        submitInProgress ||
        !hasMandatoryListingTypeData ||
        !isCompatibleCurrency;

      return (
        <Form className={classes} onSubmit={handleSubmit}>
          <ErrorMessage fetchErrors={fetchErrors} />

          {onValuesChange ? (
            <FormSpy
              subscription={{ values: true }}
              onChange={state => onValuesChange(state.values)}
            />
          ) : null}

          <FieldSelectListingType
            name="listingType"
            listingTypes={selectableListingTypes}
            hasPredefinedListingType={hasPredefinedListingType}
            onListingTypeChange={onListingTypeChange}
            formApi={formApi}
            formId={formId}
            intl={intl}
          />

          {showCategories && isCompatibleCurrency && (
            <FieldSelectCategory
              values={values}
              prefix={categoryPrefix}
              listingCategories={selectableCategories}
              formApi={formApi}
              intl={intl}
              allCategoriesChosen={allCategoriesChosen}
              setAllCategoriesChosen={setAllCategoriesChosen}
              labelFor={labelFor}
            />
          )}

          {showTitle && isCompatibleCurrency && (
            <FieldTextInput
              id={`${formId}title`}
              name="title"
              className={css.title}
              type="text"
              label={labelFor(intl.formatMessage({ id: 'EditListingDetailsForm.title' }), 'title')}
              placeholder={intl.formatMessage({
                id: 'EditListingDetailsForm.titlePlaceholder',
              })}
              maxLength={TITLE_MAX_LENGTH}
              validate={composeValidators(
                required(titleRequiredMessage),
                maxLength60Message,
                preorderCheck
              )}
              autoFocus={autoFocus}
            />
          )}

          {showDescription && isCompatibleCurrency && (
            <FieldTextInput
              id={`${formId}description`}
              name="description"
              className={css.description}
              type="textarea"
              label={labelFor(
                intl.formatMessage({ id: 'HeroDrop.quickList.descriptionLabel' }),
                'description'
              )}
              placeholder={intl.formatMessage({
                id: 'EditListingDetailsForm.descriptionPlaceholder',
              })}
              // Quick list (fix #28): optional, so a listing can go live without one
              validate={preorderCheck}
            />
          )}

          {showListingFields && isCompatibleCurrency && askItemDetails ? (
            <ItemDetailsFields
              formId={formId}
              intl={intl}
              categoryId={topCategoryId}
              numberRequiredInConsole={!!itemNumberConfig?.saveConfig?.isRequired}
              labelFor={labelFor}
            />
          ) : null}

          {showListingFields && isCompatibleCurrency && (
            <AddListingFields
              listingType={listingType}
              listingFieldsConfig={shownListingFields}
              selectedCategories={pickSelectedCategories(values)}
              formId={formId}
              intl={intl}
              labelFor={labelFor}
              values={values}
              afterField={{
                // CapeSwap trust rebuild (2-2): the grading guide, under Condition
                pub_condition: (
                  <GradingGuideLink
                    className={css.gradingGuideLink}
                    categoryId={pickSelectedCategories(values)?.[`${categoryPrefix}1`]}
                    newTab
                  />
                ),
              }}
            />
          )}

          {/* CapeSwap Collector fact tags (22 features, 21) */}
          {showListingFields && isCompatibleCurrency ? (
            <FactTagsFields formId={formId} listingId={capeswapListingId} />
          ) : null}

          {/* CapeSwap 20 Firsts: "I have this item in hand" (8) */}
          {showListingFields && isCompatibleCurrency ? (
            <FirstsDetailsFields
              formId={formId}
              transactionProcessAlias={transactionProcessAlias}
            />
          ) : null}

          {!isCompatibleCurrency && listingType && (
            <p className={css.error}>
              <FormattedMessage
                id="EditListingDetailsForm.incompatibleCurrency"
                values={{ marketplaceName, marketplaceCurrency }}
              />
            </p>
          )}

          <Button
            className={css.submitButton}
            type="submit"
            inProgress={submitInProgress}
            disabled={submitDisabled}
            ready={submitReady}
          >
            {saveActionMsg}
          </Button>
          <MissingFieldsNote show={!submitInProgress && !disabled} />
        </Form>
      );
    }}
  />
);

export default EditListingDetailsForm;
