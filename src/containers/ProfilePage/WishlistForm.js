import React, { useState } from 'react';

import { useIntl } from '../../util/reactIntl';
import { parseAmount } from '../../util/capeswapCollection';
import { MAX_WISH_TITLE_LENGTH } from '../../util/capeswapWishlist';

import css from './CollectionItemForm.module.css';

/**
 * CapeSwap: add something to the wishlist. Only the owner sees the wishlist; nothing is sent
 * to anyone and there are no alerts.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.categories Console categories ({ id, name })
 * @param {Function} props.onSave ({ title, category, maxAmount }) => Promise
 * @param {Function} props.onCancel
 * @returns {JSX.Element}
 */
const WishlistForm = props => {
  const { categories, onSave, onCancel } = props;
  const intl = useIntl();
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.profile.wishForm.${id}` }, values);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [max, setMax] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const maxAmount = parseAmount(max);
  const titleMissing = title.trim().length === 0;

  const handleSubmit = e => {
    e.preventDefault();
    setTouched(true);
    if (titleMissing || !maxAmount.valid || busy) {
      return;
    }
    setBusy(true);
    setFailed(false);
    onSave({ title, category: category || null, maxAmount: maxAmount.cents }).catch(() => {
      setBusy(false);
      setFailed(true);
    });
  };

  return (
    <form className={css.root} onSubmit={handleSubmit} noValidate>
      <h2 className={css.heading}>{t('title')}</h2>

      <label className={css.field}>
        <span className={css.label}>{t('what')}</span>
        <input
          className={css.input}
          type="text"
          value={title}
          maxLength={MAX_WISH_TITLE_LENGTH}
          onChange={e => setTitle(e.target.value)}
          placeholder={t('whatPlaceholder')}
          aria-invalid={touched && titleMissing}
          required
        />
        {touched && titleMissing ? <span className={css.error}>{t('whatRequired')}</span> : null}
      </label>

      <div className={css.row}>
        <label className={css.field}>
          <span className={css.label}>{t('category')}</span>
          <select
            className={css.input}
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            <option value="">{t('anyCategory')}</option>
            {categories.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          <span className={css.label}>{t('max')}</span>
          <span className={css.moneyInput}>
            <span aria-hidden="true">$</span>
            <input
              className={css.input}
              type="text"
              inputMode="decimal"
              value={max}
              onChange={e => setMax(e.target.value)}
              placeholder="0"
              aria-invalid={!maxAmount.valid}
            />
          </span>
          {!maxAmount.valid ? <span className={css.error}>{t('amountInvalid')}</span> : null}
        </label>
      </div>

      <p className={css.note}>{t('privacy')}</p>

      {failed ? (
        <p className={css.failed} role="alert">
          {t('saveFailed')}
        </p>
      ) : null}

      <div className={css.buttons}>
        <button type="submit" className={css.save} disabled={busy}>
          {t(busy ? 'saving' : 'add')}
        </button>
        <button type="button" className={css.cancel} onClick={onCancel} disabled={busy}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
};

export default WishlistForm;
