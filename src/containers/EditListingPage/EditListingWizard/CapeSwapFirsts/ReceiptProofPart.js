import React, { useState } from 'react';

import configFirsts from '../../../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { firstsUploadPrivatePhoto } from '../../../../util/capeswapFirsts';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import {
  checkReceiptInput,
  receiptMonthOf,
  receiptStatusOf,
} from '../../../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Receipt on File (7): the "Original receipt" part of the Proof step. All optional:
 * the receipt photo, the store and the month and year it was bought.
 *
 * The photo goes straight to the private storage (never to the listing photos). The step's
 * submit sends the receipt to /api/firsts/receipt (planReceipt below says what to send), and the
 * CapeSwap team reviews it. Until they approve, the listing shows nothing about it.
 */

/**
 * The receipt values the part starts with: what is saved on the listing (its privateData,
 * which only the seller reads).
 */
export const receiptValuesOf = listing => {
  const saved = listing?.attributes?.privateData?.receipt;
  const month = receiptMonthOf(saved?.month);
  return {
    newKey: null,
    hasSavedPhoto: typeof saved?.photoKey === 'string',
    store: typeof saved?.store === 'string' ? saved.store : '',
    month: month ? `${month.month}` : '',
    year: month ? `${month.year}` : '',
    remove: false,
  };
};

/**
 * What the step's submit does with the receipt.
 *
 * @param {Object} values the part's values (receiptValuesOf, then changed by the seller)
 * @param {Object} listing
 * @returns {{ action: 'none' } | { action: 'remove' } | { action: 'save', body: Object }
 *   | { action: 'invalid', error: 'photo'|'store'|'month'|'future' }}
 */
export const planReceipt = (values, listing, now = Date.now()) => {
  const saved = receiptValuesOf(listing);
  if (values.remove) {
    return saved.hasSavedPhoto ? { action: 'remove' } : { action: 'none' };
  }
  const typed = values.store.trim() !== '' || values.month !== '' || values.year.trim() !== '';
  if (!values.newKey && !saved.hasSavedPhoto && !typed) {
    return { action: 'none' };
  }
  if (!values.newKey && !saved.hasSavedPhoto) {
    return { action: 'invalid', error: 'photo' };
  }
  const checked = checkReceiptInput(values, {
    now,
    storeMax: configFirsts.receiptStoreMax,
    firstYear: configFirsts.receiptFirstYear,
  });
  if (!checked.ok) {
    return { action: 'invalid', error: checked.error };
  }
  const savedMonth = saved.year ? `${saved.year}-${saved.month.padStart(2, '0')}` : '';
  const unchanged =
    !values.newKey &&
    checked.store === saved.store.replace(/\s+/g, ' ').trim() &&
    checked.month === savedMonth &&
    !!receiptStatusOf(listing?.attributes?.metadata);
  if (unchanged) {
    return { action: 'none' };
  }
  return {
    action: 'save',
    body: {
      ...(values.newKey ? { photoKey: values.newKey } : {}),
      store: values.store,
      month: Number(values.month),
      year: Number(values.year),
    },
  };
};

const STATUS_WORDS = {
  pending: 'HeroDrop.firsts.receipt.statusPending',
  approved: 'HeroDrop.firsts.receipt.statusApproved',
  rejected: 'HeroDrop.firsts.receipt.statusRejected',
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Object} props.values the part's values
 * @param {Function} props.onChange (values) => void
 * @param {Function} props.onBusy (busy) => void, true while the photo uploads
 * @param {string?} props.error what planReceipt or the server found wrong
 * @returns {JSX.Element}
 */
const ReceiptProofPart = props => {
  const { listing, values, onChange, onBusy, error } = props;
  const intl = useIntl();
  const [upload, setUpload] = useState('idle');
  const status = values.remove ? null : receiptStatusOf(listing?.attributes?.metadata);
  const hasPhoto = !values.remove && (!!values.newKey || values.hasSavedPhoto);
  const set = changes => onChange({ ...values, ...changes });
  const errorId = 'proof-receipt-error';

  const onPickPhoto = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setUpload('uploading');
    onBusy(true);
    try {
      const clean = await cleanPhotoForUpload(file, 1);
      const answer = await firstsUploadPrivatePhoto(clean, 'receipt');
      if (!answer.ok || typeof answer.key !== 'string') {
        throw new Error(answer.error || 'failed');
      }
      set({ newKey: answer.key, remove: false });
      setUpload('idle');
    } catch (err) {
      setUpload('failed');
    }
    onBusy(false);
  };

  const months = Array.from({ length: 12 }, (_, i) => ({
    value: `${i + 1}`,
    label: intl.formatDate(Date.UTC(2020, i, 15), { month: 'long', timeZone: 'UTC' }),
  }));

  return (
    <fieldset className={css.group} aria-describedby={error ? errorId : undefined}>
      <legend className={css.groupTitle}>
        <FormattedMessage id="HeroDrop.firsts.receipt.formTitle" />
      </legend>
      <p className={css.hint}>
        <FormattedMessage id="HeroDrop.firsts.receipt.formHint" />
      </p>
      {status ? (
        <p className={css.receiptStatus} role="status">
          <FormattedMessage id={STATUS_WORDS[status]} />
        </p>
      ) : null}

      {values.remove ? (
        <div className={css.receiptRemoving}>
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.firsts.receipt.removing" />
          </p>
          <button type="button" className={css.linkButton} onClick={() => set({ remove: false })}>
            <FormattedMessage id="HeroDrop.firsts.receipt.keep" />
          </button>
        </div>
      ) : (
        <>
          <div className={css.photoRow}>
            {hasPhoto ? (
              <p className={css.receiptPhotoLine}>
                <FormattedMessage
                  id={
                    values.newKey
                      ? 'HeroDrop.firsts.receipt.photoAdded'
                      : 'HeroDrop.firsts.receipt.photoSaved'
                  }
                />
              </p>
            ) : null}
            <div>
              <input
                id="proof-receipt-photo"
                className={css.fileInput}
                type="file"
                accept="image/*"
                disabled={upload === 'uploading'}
                onChange={onPickPhoto}
              />
              <label htmlFor="proof-receipt-photo" className={css.photoButton}>
                <FormattedMessage
                  id={
                    hasPhoto
                      ? 'HeroDrop.firsts.receipt.photoChange'
                      : 'HeroDrop.firsts.receipt.photoAdd'
                  }
                />
              </label>
            </div>
          </div>
          {upload === 'uploading' ? (
            <p className={css.hint} role="status">
              <FormattedMessage id="HeroDrop.firsts.receipt.photoUploading" />
            </p>
          ) : null}
          {upload === 'failed' ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.firsts.receipt.photoFailed" />
            </p>
          ) : null}

          <div className={css.receiptFields}>
            <label className={css.receiptStore}>
              <span className={css.fieldLabel}>
                <FormattedMessage id="HeroDrop.firsts.receipt.storeLabel" />
              </span>
              <input
                className={css.numberInput}
                type="text"
                value={values.store}
                maxLength={configFirsts.receiptStoreMax}
                autoComplete="off"
                placeholder={intl.formatMessage({ id: 'HeroDrop.firsts.receipt.storePlaceholder' })}
                onChange={e => set({ store: e.target.value })}
              />
            </label>
            <label className={css.numberField}>
              <span className={css.fieldLabel}>
                <FormattedMessage id="HeroDrop.firsts.receipt.monthLabel" />
              </span>
              <select
                className={css.select}
                value={values.month}
                onChange={e => set({ month: e.target.value })}
              >
                <option value="">
                  {intl.formatMessage({ id: 'HeroDrop.firsts.receipt.monthPlaceholder' })}
                </option>
                {months.map(m => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={css.numberField}>
              <span className={css.fieldLabel}>
                <FormattedMessage id="HeroDrop.firsts.receipt.yearLabel" />
              </span>
              <input
                className={css.numberInput}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={values.year}
                placeholder="2021"
                onChange={e => set({ year: e.target.value })}
              />
            </label>
          </div>

          {values.hasSavedPhoto ? (
            <button type="button" className={css.linkButton} onClick={() => set({ remove: true })}>
              <FormattedMessage id="HeroDrop.firsts.receipt.remove" />
            </button>
          ) : null}
        </>
      )}

      {error ? (
        <p id={errorId} className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.firsts.receipt.error.${error}`} />
        </p>
      ) : null}
    </fieldset>
  );
};

export default ReceiptProofPart;
