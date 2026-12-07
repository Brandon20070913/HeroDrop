import React, { useState } from 'react';

import { useIntl } from '../../util/reactIntl';
import {
  CAPESWAP_SOURCE,
  CAPESWAP_VALUE_RULES,
  COLLECTION_PRIVATE_KEYS,
  ESTIMATE_SOURCE,
  amountToText,
  capeswapSuggestionOf,
  formatValueAmount,
  parseAmount,
  valueSourceOf,
} from '../../util/capeswapCollection';
import { capeswapSourceText } from './ProfileItems';

import css from './CollectionItemForm.module.css';

/**
 * CapeSwap: "Edit value" for one collection item (owner only). The owner picks where the
 * item's value comes from:
 * - "Your estimate": what they type. Always theirs: CapeSwap never changes it.
 * - "CapeSwap value": the middle price of completed CapeSwap sales of the same item in the
 *   last 90 days (at least 3 sales). Only offered when CapeSwap has one.
 * "Keep this item updated with CapeSwap value" lets the item follow CapeSwap value from now on.
 * When "Keep all items updated" is on in Edit shop, the switch shows as on and cannot change.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.item the collection item (with private data)
 * @param {boolean} props.keepAllUpdated the owner's "Keep all items updated" setting
 * @param {Function} props.onSave (choice) => Promise; choice as itemValueParams takes it
 * @param {Function} props.onCancel
 * @returns {JSX.Element}
 */
const ItemValueForm = props => {
  const { item, keepAllUpdated = false, onSave, onCancel } = props;
  const intl = useIntl();
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.profile.valueForm.${id}` }, values);

  const privateData = item?.attributes?.privateData || {};
  const suggestion = capeswapSuggestionOf(item);
  const ownSetting = privateData[COLLECTION_PRIVATE_KEYS.keepCapeswapUpdated] === true;

  // The start values are taken once, so typing is never undone by a page update
  const [source, setSource] = useState(
    valueSourceOf(item) === CAPESWAP_SOURCE ? CAPESWAP_SOURCE : ESTIMATE_SOURCE
  );
  const [estimate, setEstimate] = useState(
    amountToText(privateData[COLLECTION_PRIVATE_KEYS.estimatedValue])
  );
  const [keepUpdated, setKeepUpdated] = useState(ownSetting);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const estimateAmount = parseAmount(estimate);
  const follows = keepAllUpdated || keepUpdated;
  // While the item follows CapeSwap value and there is one, the estimate is kept but not used
  const estimateLocked = follows && !!suggestion;
  const chosen = estimateLocked ? CAPESWAP_SOURCE : source;
  const canSave = estimateAmount.valid && !busy;
  const name = item?.attributes?.title;

  const pickEstimate = () => {
    setSource(ESTIMATE_SOURCE);
    if (!keepAllUpdated) {
      setKeepUpdated(false);
    }
  };

  const toggleKeepUpdated = e => {
    const on = e.target.checked;
    setKeepUpdated(on);
    if (on && suggestion) {
      setSource(CAPESWAP_SOURCE);
    }
  };

  const handleSubmit = e => {
    e.preventDefault();
    if (!canSave) {
      return;
    }
    setBusy(true);
    setFailed(false);
    const choice = {
      estimate: estimateAmount.cents,
      source: chosen === CAPESWAP_SOURCE && suggestion ? CAPESWAP_SOURCE : ESTIMATE_SOURCE,
      ...(keepAllUpdated ? {} : { keepUpdated }),
    };
    onSave(choice).catch(() => {
      setBusy(false);
      setFailed(true);
    });
  };

  return (
    <form className={css.root} onSubmit={handleSubmit} noValidate>
      <div className={css.headingGroup}>
        <h2 className={css.heading}>{t('title')}</h2>
        {name ? <p className={css.help}>{name}</p> : null}
      </div>

      <fieldset className={css.choices}>
        <legend className={css.label}>{t('sourceLegend')}</legend>

        <label className={css.choice}>
          <input
            className={css.radio}
            type="radio"
            name="valueSource"
            value={ESTIMATE_SOURCE}
            checked={chosen === ESTIMATE_SOURCE}
            onChange={pickEstimate}
            disabled={estimateLocked}
          />
          <span className={css.choiceText}>
            <span className={css.choiceTitle}>{t('estimate')}</span>
            <span className={css.help}>{t('estimateHelp')}</span>
          </span>
        </label>
        <span className={css.moneyInput}>
          <span aria-hidden="true">$</span>
          <input
            className={css.input}
            type="text"
            inputMode="decimal"
            value={estimate}
            onChange={e => setEstimate(e.target.value)}
            onFocus={() => (estimateLocked ? null : setSource(ESTIMATE_SOURCE))}
            placeholder="0"
            aria-label={t('estimateInput')}
            aria-invalid={!estimateAmount.valid}
          />
        </span>
        {!estimateAmount.valid ? (
          <span className={css.error}>
            {intl.formatMessage({ id: 'HeroDrop.profile.form.amountInvalid' })}
          </span>
        ) : null}

        <label className={css.choice}>
          <input
            className={css.radio}
            type="radio"
            name="valueSource"
            value={CAPESWAP_SOURCE}
            checked={chosen === CAPESWAP_SOURCE}
            onChange={() => setSource(CAPESWAP_SOURCE)}
            disabled={!suggestion}
          />
          <span className={css.choiceText}>
            <span className={css.choiceTitle}>
              {suggestion
                ? t('capeswapWithAmount', {
                    amount: formatValueAmount(intl, suggestion.amount).text,
                  })
                : t('capeswap')}
            </span>
            <span className={css.help}>
              {suggestion
                ? capeswapSourceText(intl, suggestion)
                : t('capeswapNone', {
                    sales: CAPESWAP_VALUE_RULES.minSales,
                    days: CAPESWAP_VALUE_RULES.windowDays,
                  })}
            </span>
          </span>
        </label>
      </fieldset>

      <label className={css.switchRow}>
        <input
          className={css.checkbox}
          type="checkbox"
          checked={follows}
          onChange={toggleKeepUpdated}
          disabled={keepAllUpdated}
        />
        <span className={css.choiceText}>
          <span className={css.choiceTitle}>{t('keepUpdated')}</span>
          <span className={css.help}>
            {t(keepAllUpdated ? 'keepUpdatedAll' : 'keepUpdatedHelp')}
          </span>
        </span>
      </label>

      <p className={css.note}>{t('privacy')}</p>

      {failed ? (
        <p className={css.failed} role="alert">
          {intl.formatMessage({ id: 'HeroDrop.profile.form.saveFailed' })}
        </p>
      ) : null}

      <div className={css.buttons}>
        <button type="submit" className={css.save} disabled={busy}>
          {intl.formatMessage({
            id: busy ? 'HeroDrop.profile.form.saving' : 'HeroDrop.profile.form.save',
          })}
        </button>
        <button type="button" className={css.cancel} onClick={onCancel} disabled={busy}>
          {intl.formatMessage({ id: 'HeroDrop.profile.form.cancel' })}
        </button>
      </div>
    </form>
  );
};

export default ItemValueForm;
