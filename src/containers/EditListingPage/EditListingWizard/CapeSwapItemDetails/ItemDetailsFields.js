import React from 'react';

import configCapeSwapTrust from '../../../../config/configCapeSwapTrust';
import { FieldTextInput } from '../../../../components';
import { composeValidators, maxLength, required } from '../../../../util/validators';
import {
  FORM_NAMES,
  isRecentSalesOn,
  itemDetailsFor,
} from '../../../../util/capeswapRecentSalesCore';

import css from './ItemDetailsFields.module.css';

const rules = () => configCapeSwapTrust.recentSales || {};

/**
 * True when the sell form asks "What is this item?" for this top category (and then the
 * Console field "Item or set number" is asked in this group, not on its own).
 *
 * @param {string?} categoryId
 * @returns {boolean}
 */
export const asksItemDetails = categoryId => isRecentSalesOn() && !!itemDetailsFor(categoryId);

/**
 * CapeSwap trust rebuild (1-7): "What is this item?" on the first step of the sell form. The
 * boxes and their labels follow the top category: for comics Publisher, Series, Issue number
 * and Variant; for LEGO sets the set number only; and so on (configCapeSwapTrust.js,
 * recentSales.itemDetails). They are how recent sales of the same item are found.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {Object} props.intl
 * @param {string?} props.categoryId the chosen top category
 * @param {boolean?} props.numberRequiredInConsole Console marks "Item or set number" required
 * @param {Function?} props.labelFor (label, name) => label with the AI mark when the AI filled it
 * @returns {JSX.Element|null}
 */
const ItemDetailsFields = props => {
  const { formId, intl, categoryId, numberRequiredInConsole, labelFor = label => label } = props;
  const details = isRecentSalesOn() ? itemDetailsFor(categoryId) : null;
  if (!details) {
    return null;
  }
  const suggestions = (rules().makerSuggestions || {})[categoryId] || [];
  const listId = `${formId}.itemMakers`;
  const hasMessage = id => typeof intl.messages?.[id] === 'string';

  return (
    <fieldset className={css.root}>
      <legend className={css.title}>
        {intl.formatMessage({ id: 'HeroDrop.itemDetails.title' })}
      </legend>
      <p className={css.intro}>{intl.formatMessage({ id: 'HeroDrop.itemDetails.intro' })}</p>
      {details.ask.map(key => {
        const name = FORM_NAMES[key];
        const base = `HeroDrop.itemDetails.${details.labels}.${key}`;
        const label = intl.formatMessage({ id: `${base}.label` });
        const isRequired =
          details.required.includes(key) || (key === 'itemNumber' && !!numberRequiredInConsole);
        const shownLabel = isRequired
          ? label
          : intl.formatMessage({ id: 'HeroDrop.itemDetails.optional' }, { label });
        const hint = hasMessage(`${base}.hint`) ? intl.formatMessage({ id: `${base}.hint` }) : null;
        const max =
          key === 'itemNumber' ? rules().itemNumberMaxLength || 30 : rules().maxLength || 80;
        const tooLong = intl.formatMessage({ id: 'HeroDrop.itemDetails.tooLong' }, { max });
        const validate = isRequired
          ? composeValidators(
              required(intl.formatMessage({ id: 'HeroDrop.itemDetails.required' }, { label })),
              maxLength(tooLong, max)
            )
          : maxLength(tooLong, max);
        const withList = key === 'brand' && suggestions.length > 0 ? { list: listId } : {};
        return (
          <FieldTextInput
            key={name}
            id={`${formId}.${name}`}
            name={name}
            className={css.field}
            type="text"
            label={labelFor(shownLabel, name)}
            helpText={hint}
            maxLength={max}
            autoComplete="off"
            aria-required={isRequired ? 'true' : undefined}
            validate={validate}
            {...withList}
          />
        );
      })}
      {details.ask.includes('brand') && suggestions.length > 0 ? (
        <datalist id={listId}>
          {suggestions.map(maker => (
            <option key={maker} value={maker} />
          ))}
        </datalist>
      ) : null}
    </fieldset>
  );
};

export default ItemDetailsFields;
