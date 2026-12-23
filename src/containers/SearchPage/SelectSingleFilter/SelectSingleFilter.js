import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../../util/reactIntl';
import {
  parseSelectFilterOptions,
  pickInitialValuesForFieldSelectTree,
} from '../../../util/search';

import { FieldSelectTree } from '../../../components';

import FilterPlain from '../FilterPlain/FilterPlain';
import FilterPopup from '../FilterPopup/FilterPopup';
import OptionCount from '../FilterCounts/OptionCount';
import { GroupOfFieldCheckboxes, format } from '../SelectMultipleFilter/SelectMultipleFilter';

import css from './SelectSingleFilter.module.css';

const getQueryParamName = queryParamNames => {
  return Array.isArray(queryParamNames) ? queryParamNames[0] : queryParamNames;
};

// CapeSwap: the type filter's name in the category filter's own form (typeFilter)
const TYPE_FIELD = 'typeOfPicked';

const getBranchPath = (primaryOptions, currentSelections) => {
  const currentSelectionsEntries = Object.entries(currentSelections).sort(([k, v]) => k);
  return currentSelectionsEntries.reduce((branchPath, entry) => {
    const [levelKey, selectedOption] = entry;

    const currentOptions =
      branchPath.length > 0 ? branchPath[branchPath.length - 1].suboptions : primaryOptions;
    const foundOption = currentOptions.find(o => o.option === selectedOption);
    const foundOptionWithLevelKeyMaybe = foundOption ? [{ ...foundOption, levelKey }] : [];

    return [...branchPath, ...foundOptionWithLevelKeyMaybe];
  }, []);
};

/**
 * SelectSingleFilter component
 *
 * @component
 * @param {Object} props
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} props.id - The id
 * @param {string} props.name - The name
 * @param {React.ReactNode} props.label - The label
 * @param {Array<string>} props.queryParamNames - The query param names
 * @param {Object} props.initialValues - The initial values
 * @param {Array<Object>} props.options - The options
 * @param {Function} props.onSubmit - The function to handle the submit
 * @param {boolean} [props.showAsPopup] - Whether to show as popup
 * @param {number} [props.contentPlacementOffset] - The content placement offset
 * @param {boolean} [props.isNestedEnum] - Whether the enum is nested
 * @param {Object} [props.optionCounts] - How many items each first-level option finds (RR-12)
 * @param {Object} [props.typeFilter] - The type filter of the picked first-level option, shown
 *   right under it: { ofOption, queryParamName, label, options, schemaType, searchMode, value }
 * @returns {JSX.Element}
 */
const SelectSingleFilter = props => {
  const intl = useIntl();
  const {
    rootClassName,
    className,
    showAsPopup = false,
    options,
    isNestedEnum = false,
    id,
    name,
    label,
    queryParamNames,
    initialValues,
    contentPlacementOffset = 0,
    onSubmit,
    getAriaLabel,
    optionCounts,
    typeFilter,
    ...rest
  } = props;

  const queryParamName = getQueryParamName(queryParamNames);
  const hasInitialValues = !!initialValues && !!initialValues[queryParamName];

  // CapeSwap search filters (RR-12): the number after an option of the first level
  const countOf = (option, level) => {
    const count = level === 1 ? optionCounts?.[option] : null;
    return Number.isInteger(count)
      ? {
          node: <OptionCount count={count} />,
          text: intl.formatMessage({ id: 'HeroDrop.filters.countSpoken' }, { count }),
        }
      : null;
  };

  const classes = classNames(rootClassName || css.root, className);
  const labelClass = hasInitialValues ? css.labelPlainSelected : css.labelPlain;
  const labelForPlain = <span className={labelClass}>{label}</span>;

  // Pass the initial values with the name key so that
  // they can be passed to the correct field
  const pickedInitialValues = {
    [name]: pickInitialValuesForFieldSelectTree(name, initialValues, isNestedEnum),
    ...(typeFilter
      ? { [TYPE_FIELD]: typeFilter.value ? parseSelectFilterOptions(typeFilter.value) : [] }
      : {}),
  };

  // The type filter is part of this filter's form: a form can't hold another form
  const typeBelow = (option, level) =>
    typeFilter && level === 1 && option === typeFilter.ofOption ? (
      <GroupOfFieldCheckboxes
        className={css.typeGroup}
        legendClassName={css.typeLegend}
        name={TYPE_FIELD}
        id={`${id}-type-group`}
        options={typeFilter.options}
        legend={typeFilter.label}
      />
    ) : null;

  // The type filter's part of the address. It leaves with its category.
  const typeParamOf = values => {
    if (!typeFilter) {
      return {};
    }
    const { queryParamName: typeParamName, schemaType, searchMode, ofOption } = typeFilter;
    const isSameCategory = values?.[name]?.[`${name}1`] === ofOption;
    const picked = isSameCategory ? values?.[TYPE_FIELD] : null;
    return format(picked, typeParamName, schemaType, searchMode);
  };

  const branchPath = getBranchPath(options, pickedInitialValues[name]);
  const categorySelection = branchPath.map(option => option.label).join('/');

  const handleSubmit = queryParamNames => values => {
    const isArray = Array.isArray(queryParamNames);
    const hasMultipleQueryParams = isArray && queryParamNames.length > 1;
    const hasSingleQueryParam = isArray && queryParamNames.length === 1;
    const firstQueryParamName = isArray ? queryParamNames[0] : queryParamNames;

    // Nested options create multiple query params
    //   - E.g. categoryLevel1: 'v1', categoryLevel2: 'v2', categoryLevel3: 'v3'
    // If there's only a single query param in use, we flatten the value
    //   - E.g. categoryLevel: 'value'
    const usedValue = hasMultipleQueryParams
      ? queryParamNames.reduce((acc, p, i) => {
          const k = `${name}${i + 1}`;
          const v = values?.[name]?.[k] || null;
          return { ...acc, [p]: v };
        }, {})
      : hasSingleQueryParam
      ? { [firstQueryParamName]: values?.[name]?.[`${name}1`] || null }
      : values;
    onSubmit(typeFilter ? { ...usedValue, ...typeParamOf(values) } : usedValue);
  };

  return showAsPopup ? (
    <FilterPopup
      className={classes}
      rootClassName={rootClassName}
      label={label}
      ariaLabel={getAriaLabel(label, categorySelection)}
      isSelected={hasInitialValues}
      id={`${id}.popup`}
      showAsPopup
      contentPlacementOffset={contentPlacementOffset}
      onSubmit={handleSubmit(queryParamNames)}
      initialValues={pickedInitialValues}
      keepDirtyOnReinitialize
      {...rest}
    >
      <FieldSelectTree
        name={name}
        options={options}
        optionExtra={countOf}
        optionBelow={typeBelow}
      />
    </FilterPopup>
  ) : (
    <FilterPlain
      className={className}
      rootClassName={rootClassName}
      label={labelForPlain}
      ariaLabel={getAriaLabel(label, categorySelection)}
      isSelected={hasInitialValues}
      id={`${id}.plain`}
      liveEdit
      onSubmit={handleSubmit(queryParamNames)}
      initialValues={pickedInitialValues}
      {...rest}
    >
      <FieldSelectTree
        name={name}
        options={options}
        optionExtra={countOf}
        optionBelow={typeBelow}
      />
    </FilterPlain>
  );
};

export default SelectSingleFilter;
