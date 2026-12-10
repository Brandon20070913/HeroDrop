import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { bundleOf } from '../../util/capeswapDeals';
import { bundleProblem, saveBundleSettings } from '../../util/capeswapBundles';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapDeals.module.css';

const usd = (intl, cents) =>
  intl.formatNumber((cents || 0) / 100, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });

const wholeNumber = text => (/^\d{1,3}$/.test(`${text}`.trim()) ? Number(`${text}`.trim()) : NaN);
// "2" or "2.50" in dollars as whole cents, or NaN
const centsOf = text => {
  const clean = `${text}`.trim().replace(/^\$/, '');
  return /^\d{1,3}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN;
};

/**
 * CapeSwap Bundle and save (22 features, 7): the seller's settings. A percent off for 2 or
 * more items bought together, and the shipping fee for each extra item.
 *
 * @component
 * @returns {JSX.Element}
 */
const BundlePanel = () => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const currentUser = useSelector(state => state.user?.currentUser);
  const saved = bundleOf(currentUser);
  const [percent, setPercent] = useState(saved ? `${saved.percent}` : '');
  const [fee, setFee] = useState(saved ? `${saved.extraShippingCents / 100}` : '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const limits = {
    maxPercent: configFeatures22.bundleMaxPercent,
    maxFee: usd(intl, configFeatures22.bundleMaxExtraShippingCents),
  };

  const save = (bundle, doneId) => {
    setSaving(true);
    setMessage(null);
    dispatch(saveBundleSettings(bundle)).then(result => {
      setSaving(false);
      setMessage(result.ok ? { id: doneId } : { id: 'HeroDrop.bundle.error.failed', bad: true });
    });
  };

  const onSubmit = e => {
    e.preventDefault();
    const bundle = {
      percent: `${percent}`.trim() === '' ? 0 : wholeNumber(percent),
      extraShippingCents: `${fee}`.trim() === '' ? 0 : centsOf(fee),
    };
    const problem = bundleProblem(bundle);
    if (problem) {
      setMessage({ id: `HeroDrop.bundle.error.${problem}`, bad: true });
      return;
    }
    save(bundle, 'HeroDrop.bundle.saved');
  };

  return (
    <section className={css.panel} aria-labelledby="capeswapBundleTitle">
      <h2 id="capeswapBundleTitle" className={css.panelTitle}>
        <FormattedMessage id="HeroDrop.bundle.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.bundle.intro" />
      </p>
      {saved ? (
        <p className={css.good}>
          <FormattedMessage
            id="HeroDrop.bundle.current"
            values={{ percent: saved.percent, fee: usd(intl, saved.extraShippingCents) }}
          />
        </p>
      ) : null}
      <form className={css.form} onSubmit={onSubmit} noValidate>
        <div className={css.fields}>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapBundlePercent">
              <FormattedMessage id="HeroDrop.bundle.percentLabel" />
            </label>
            <input
              id="capeswapBundlePercent"
              className={css.textInput}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={percent}
              onChange={e => setPercent(e.target.value)}
              aria-describedby="capeswapBundlePercentHint"
            />
            <span id="capeswapBundlePercentHint" className={css.note}>
              <FormattedMessage id="HeroDrop.bundle.percentHint" values={limits} />
            </span>
          </div>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapBundleFee">
              <FormattedMessage id="HeroDrop.bundle.feeLabel" />
            </label>
            <input
              id="capeswapBundleFee"
              className={css.textInput}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={fee}
              onChange={e => setFee(e.target.value)}
              aria-describedby="capeswapBundleFeeHint"
            />
            <span id="capeswapBundleFeeHint" className={css.note}>
              <FormattedMessage id="HeroDrop.bundle.feeHint" values={limits} />
            </span>
          </div>
        </div>
        <div className={css.actions}>
          <PillButton type="submit" disabled={saving}>
            <FormattedMessage id={saved ? 'HeroDrop.bundle.save' : 'HeroDrop.bundle.start'} />
          </PillButton>
          {saved ? (
            <PillButton
              variant="secondary"
              disabled={saving}
              onClick={() => save(null, 'HeroDrop.bundle.stopped')}
            >
              <FormattedMessage id="HeroDrop.bundle.stop" />
            </PillButton>
          ) : null}
        </div>
        <p className={message?.bad ? css.error : css.note} role="status">
          {message ? <FormattedMessage id={message.id} values={limits} /> : null}
        </p>
      </form>
    </section>
  );
};

export default BundlePanel;
