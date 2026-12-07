/**
 * CapeSwap feature 13, Bulk edit by sentence: the words for a change in the preview table.
 */
import { types as sdkTypes } from '../../util/sdkLoader';
import { formatMoney } from '../../util/currency';

const { Money } = sdkTypes;

const money = (intl, value) =>
  value && Number.isFinite(value.amount)
    ? formatMoney(intl, new Money(value.amount, value.currency))
    : null;

const fieldValueText = (field, value, intl) => {
  if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) {
    return intl.formatMessage({ id: 'HeroDrop.bulkEdit.value.empty' });
  }
  const options = field?.enumOptions || [];
  const label = v => options.find(o => `${o.option}` === `${v}`)?.label || `${v}`;
  if (Array.isArray(value)) {
    return value.map(label).join(', ');
  }
  if (typeof value === 'boolean') {
    return intl.formatMessage({
      id: value ? 'HeroDrop.bulkEdit.value.yes' : 'HeroDrop.bulkEdit.value.no',
    });
  }
  return label(value);
};

/**
 * The text for one side (before or after) of a change.
 *
 * @param {Object} change { kind, key?, before, after }
 * @param {'before'|'after'} side
 * @param {Object} intl
 * @param {Array} listingFields the listing fields from the config
 * @returns {string}
 */
export const sideText = (change, side, intl, listingFields = []) => {
  const value = change[side];
  switch (change.kind) {
    case 'price-percent':
    case 'price-amount':
      return money(intl, value) || intl.formatMessage({ id: 'HeroDrop.bulkEdit.value.empty' });
    case 'set-shipping':
      if (!value?.enabled) {
        return intl.formatMessage({ id: 'HeroDrop.bulkEdit.value.noShipping' });
      }
      return value.amount === 0
        ? intl.formatMessage({ id: 'HeroDrop.bulkEdit.value.freeShipping' })
        : money(intl, value) || intl.formatMessage({ id: 'HeroDrop.bulkEdit.value.empty' });
    case 'set-field':
    case 'remove-field':
      return fieldValueText(listingFields.find(f => f.key === change.key), value, intl);
    case 'close':
    case 'reopen':
      return intl.formatMessage({
        id: value === 'closed' ? 'HeroDrop.bulkEdit.value.closed' : 'HeroDrop.bulkEdit.value.live',
      });
    default:
      return '';
  }
};

/**
 * What the column of changes is called: Price, Shipping, the field's name, or Status.
 */
export const changeLabel = (kind, key, intl, listingFields = []) => {
  switch (kind) {
    case 'price-percent':
    case 'price-amount':
      return intl.formatMessage({ id: 'HeroDrop.bulkEdit.column.price' });
    case 'set-shipping':
      return intl.formatMessage({ id: 'HeroDrop.bulkEdit.column.shipping' });
    case 'set-field':
    case 'remove-field': {
      const field = listingFields.find(f => f.key === key);
      return field?.showConfig?.label || field?.saveConfig?.label || field?.label || key || '';
    }
    default:
      return intl.formatMessage({ id: 'HeroDrop.bulkEdit.column.status' });
  }
};

/**
 * The text key for a question the server asks in place of a plan.
 */
export const askMessageId = code => {
  switch (code) {
    case 'unknown-filter':
      return 'HeroDrop.bulkEdit.ask.unknownFilter';
    case 'cant-do':
      return 'HeroDrop.bulkEdit.ask.cantDo';
    case 'none-match':
      return 'HeroDrop.bulkEdit.ask.noneMatch';
    case 'too-many':
      return 'HeroDrop.bulkEdit.ask.tooMany';
    default:
      return 'HeroDrop.bulkEdit.ask.unclear';
  }
};

/**
 * The text key for why a listing was left as it is.
 */
export const skippedMessageId = reason => {
  switch (reason) {
    case 'below-minimum':
      return 'HeroDrop.bulkEdit.skipped.belowMinimum';
    case 'field-not-used':
      return 'HeroDrop.bulkEdit.skipped.fieldNotUsed';
    case 'no-price':
      return 'HeroDrop.bulkEdit.skipped.noPrice';
    case 'sold':
      return 'HeroDrop.bulkEdit.skipped.sold';
    case 'changed-since':
      return 'HeroDrop.bulkEdit.skipped.changedSince';
    case 'expired':
      return 'HeroDrop.bulkEdit.skipped.expired';
    default:
      return 'HeroDrop.bulkEdit.skipped.failed';
  }
};
