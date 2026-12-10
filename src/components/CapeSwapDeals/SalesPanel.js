import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { normalizeCode, today } from '../../util/capeswapDeals';
import {
  codeProblem,
  loadSaleListings,
  saleProblem,
  saveSale,
  saveShopCodes,
  shopCodesOf,
} from '../../util/capeswapShopSales';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapDeals.module.css';

// A saved day ('2026-12-20') as "Dec 20, 2026". Noon UTC, so no time zone moves it a day.
const dayText = (intl, day) =>
  day
    ? intl.formatDate(new Date(`${day}T12:00:00Z`), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : '';

const wholeNumber = text => (/^\d{1,6}$/.test(`${text}`.trim()) ? Number(`${text}`.trim()) : NaN);

const limits = {
  min: configFeatures22.saleMinPercent,
  max: configFeatures22.saleMaxPercent,
  days: configFeatures22.saleMaxDays,
};

/**
 * The seller's sale: percent off, first and last day, and the whole shop or chosen listings.
 */
const SaleForm = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const [listings, setListings] = useState(undefined);
  const [percent, setPercent] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [scope, setScope] = useState('all');
  const [chosen, setChosen] = useState([]);
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let live = true;
    dispatch(loadSaleListings(config)).then(loaded => {
      if (!live) {
        return;
      }
      setListings(loaded);
      // A sale that is running or coming up fills the form in
      const current = (loaded || []).filter(l => l.state === 'on' || l.state === 'upcoming');
      setStartsAt(current[0]?.sale.startsAt || today());
      if (current.length > 0) {
        setPercent(`${current[0].sale.percent}`);
        setEndsAt(current[0].sale.endsAt);
        setScope(current.length === loaded.length ? 'all' : 'some');
        setChosen(current.map(l => l.id));
      }
    });
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (listings === undefined) {
    return (
      <p className={css.text} role="status">
        <FormattedMessage id="HeroDrop.sale.loading" />
      </p>
    );
  }
  if (listings === null) {
    return (
      <p className={css.error} role="alert">
        <FormattedMessage id="HeroDrop.sale.loadFailed" />
      </p>
    );
  }
  if (listings.length === 0) {
    return (
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.sale.noListings" />
      </p>
    );
  }

  const current = listings.filter(l => l.state === 'on' || l.state === 'upcoming');
  // One line per different sale (a seller normally has one)
  const groups = current.reduce((all, l) => {
    const key = `${l.sale.percent}|${l.sale.startsAt}|${l.sale.endsAt}`;
    const group = all.find(g => g.key === key);
    return group
      ? all.map(g => (g === group ? { ...g, count: g.count + 1 } : g))
      : [...all, { key, sale: l.sale, state: l.state, count: 1 }];
  }, []);
  const saving = progress !== null;

  const apply = (sale, chosenIds, doneId) => {
    setMessage(null);
    setProgress({ done: 0, total: 0 });
    return dispatch(
      saveSale({
        sale,
        chosenIds,
        listings,
        onProgress: (done, total) => setProgress({ done, total }),
      })
    ).then(result => {
      setProgress(null);
      setListings(
        listings.map(l =>
          l.id in result.sales
            ? {
                ...l,
                sale: result.sales[l.id],
                hasLeftover: false,
                state: !result.sales[l.id]
                  ? 'none'
                  : result.sales[l.id].startsAt > today()
                  ? 'upcoming'
                  : 'on',
              }
            : l
        )
      );
      setMessage(
        result.ok
          ? { id: doneId }
          : { id: 'HeroDrop.sale.savedSome', failed: result.failed, bad: true }
      );
    });
  };

  const onSubmit = e => {
    e.preventDefault();
    const sale = { percent: wholeNumber(percent), startsAt, endsAt };
    const problem = saleProblem(sale);
    const chosenIds = scope === 'all' ? listings.map(l => l.id) : chosen;
    if (problem || chosenIds.length === 0) {
      setMessage({ id: `HeroDrop.sale.error.${problem || 'none'}`, bad: true });
      return;
    }
    apply(sale, chosenIds, 'HeroDrop.sale.saved');
  };

  const toggle = id =>
    setChosen(chosen.includes(id) ? chosen.filter(c => c !== id) : [...chosen, id]);

  return (
    <form className={css.form} onSubmit={onSubmit} noValidate>
      {groups.map(g => (
        <p key={g.key} className={css.good}>
          <FormattedMessage
            id={`HeroDrop.sale.current.${g.state}`}
            values={{
              percent: g.sale.percent,
              count: g.count,
              start: dayText(intl, g.sale.startsAt),
              end: dayText(intl, g.sale.endsAt),
            }}
          />
        </p>
      ))}

      <div className={css.fields}>
        <div className={css.field}>
          <label className={css.fieldLabel} htmlFor="capeswapSalePercent">
            <FormattedMessage id="HeroDrop.sale.percentLabel" />
          </label>
          <input
            id="capeswapSalePercent"
            className={css.textInput}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={percent}
            onChange={e => setPercent(e.target.value)}
            aria-describedby="capeswapSalePercentHint"
          />
          <span id="capeswapSalePercentHint" className={css.note}>
            <FormattedMessage id="HeroDrop.sale.percentHint" values={limits} />
          </span>
        </div>
        <div className={css.field} />
        <div className={css.field}>
          <label className={css.fieldLabel} htmlFor="capeswapSaleStart">
            <FormattedMessage id="HeroDrop.sale.startLabel" />
          </label>
          <input
            id="capeswapSaleStart"
            className={css.textInput}
            type="date"
            value={startsAt}
            onChange={e => setStartsAt(e.target.value)}
          />
        </div>
        <div className={css.field}>
          <label className={css.fieldLabel} htmlFor="capeswapSaleEnd">
            <FormattedMessage id="HeroDrop.sale.endLabel" />
          </label>
          <input
            id="capeswapSaleEnd"
            className={css.textInput}
            type="date"
            value={endsAt}
            min={startsAt || undefined}
            onChange={e => setEndsAt(e.target.value)}
          />
        </div>
      </div>
      <p className={css.note}>
        <FormattedMessage id="HeroDrop.sale.daysNote" values={limits} />
      </p>

      <fieldset className={css.choices}>
        <legend className={css.fieldLabel}>
          <FormattedMessage id="HeroDrop.sale.scopeLegend" />
        </legend>
        <label className={css.check}>
          <input
            type="radio"
            name="capeswapSaleScope"
            checked={scope === 'all'}
            onChange={() => setScope('all')}
          />
          <span>
            <FormattedMessage id="HeroDrop.sale.scopeAll" values={{ count: listings.length }} />
            <span className={css.rowSub}>
              <FormattedMessage id="HeroDrop.sale.scopeAllNote" />
            </span>
          </span>
        </label>
        <label className={css.check}>
          <input
            type="radio"
            name="capeswapSaleScope"
            checked={scope === 'some'}
            onChange={() => setScope('some')}
          />
          <span>
            <FormattedMessage id="HeroDrop.sale.scopeSome" />
          </span>
        </label>
      </fieldset>

      {scope === 'some' ? (
        <fieldset className={css.choices}>
          <legend className={css.fieldLabel}>
            <FormattedMessage id="HeroDrop.sale.chooseLegend" />
          </legend>
          <div className={css.checkList}>
            {listings.map(l => (
              <label key={l.id} className={css.check}>
                <input
                  type="checkbox"
                  checked={chosen.includes(l.id)}
                  onChange={() => toggle(l.id)}
                />
                <span>
                  {l.title}
                  {l.price ? (
                    <span className={css.rowSub}>{formatMoneyShort(intl, l.price)}</span>
                  ) : null}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className={css.actions}>
        <PillButton type="submit" disabled={saving}>
          <FormattedMessage id="HeroDrop.sale.save" />
        </PillButton>
        {current.length > 0 ? (
          <PillButton
            variant="secondary"
            disabled={saving}
            onClick={() => apply(null, [], 'HeroDrop.sale.ended')}
          >
            <FormattedMessage id="HeroDrop.sale.endButton" />
          </PillButton>
        ) : null}
      </div>
      <p className={message?.bad ? css.error : css.note} role="status">
        {saving ? (
          <FormattedMessage id="HeroDrop.sale.saving" values={progress} />
        ) : message ? (
          <FormattedMessage id={message.id} values={{ ...limits, failed: message.failed }} />
        ) : null}
      </p>
    </form>
  );
};

/**
 * The seller's codes: the list, with how often each was used, and a form to add one.
 */
const CodesForm = () => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const currentUser = useSelector(state => state.user?.currentUser);
  const [code, setCode] = useState('');
  const [percent, setPercent] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [limit, setLimit] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const codes = shopCodesOf(currentUser);
  const plain = list =>
    list.map(c => ({ code: c.code, percent: c.percent, endsAt: c.endsAt, limit: c.limit }));
  const textLimits = {
    ...limits,
    minLength: configFeatures22.shopCodeMinLength,
    maxLength: configFeatures22.shopCodeMaxLength,
    maxCodes: configFeatures22.shopMaxCodes,
  };

  const save = (next, doneId) => {
    setSaving(true);
    setMessage(null);
    return dispatch(saveShopCodes(next)).then(result => {
      setSaving(false);
      setMessage(result.ok ? { id: doneId } : { id: 'HeroDrop.shopCode.error.failed', bad: true });
      return result.ok;
    });
  };

  const onSubmit = e => {
    e.preventDefault();
    const entry = {
      code: normalizeCode(code),
      percent: wholeNumber(percent),
      endsAt: endsAt || null,
      limit: `${limit}`.trim() === '' ? null : wholeNumber(limit),
    };
    const problem = codeProblem(entry, codes);
    if (problem) {
      setMessage({ id: `HeroDrop.shopCode.error.${problem}`, bad: true });
      return;
    }
    save([...plain(codes), entry], 'HeroDrop.shopCode.added').then(ok => {
      if (ok) {
        setCode('');
        setPercent('');
        setEndsAt('');
        setLimit('');
      }
    });
  };

  return (
    <>
      {codes.length === 0 ? (
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.shopCode.empty" />
        </p>
      ) : (
        <ul className={css.list}>
          {codes.map(c => (
            <li key={c.code} className={css.listRow}>
              <span className={css.rowMain}>
                <strong className={css.codeText}>{c.code}</strong>{' '}
                <FormattedMessage id="HeroDrop.sale.percentOff" values={{ percent: c.percent }} />
                <span className={css.rowSub}>
                  {c.endsAt ? (
                    <FormattedMessage
                      id="HeroDrop.shopCode.rowEnds"
                      values={{ date: dayText(intl, c.endsAt) }}
                    />
                  ) : (
                    <FormattedMessage id="HeroDrop.shopCode.rowNoEnd" />
                  )}{' '}
                  {c.limit !== null ? (
                    <FormattedMessage
                      id="HeroDrop.shopCode.rowUses"
                      values={{ uses: c.uses, limit: c.limit }}
                    />
                  ) : (
                    <FormattedMessage
                      id="HeroDrop.shopCode.rowUsesNoLimit"
                      values={{ uses: c.uses }}
                    />
                  )}
                </span>
              </span>
              {c.state !== 'on' ? (
                <span className={css.pill}>
                  <FormattedMessage id={`HeroDrop.shopCode.state.${c.state}`} />
                </span>
              ) : null}
              <PillButton
                variant="secondary"
                small
                disabled={saving}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.shopCode.removeLabel' },
                  { code: c.code }
                )}
                onClick={() =>
                  save(
                    plain(codes.filter(other => other.code !== c.code)),
                    'HeroDrop.shopCode.removed'
                  )
                }
              >
                <FormattedMessage id="HeroDrop.shopCode.remove" />
              </PillButton>
            </li>
          ))}
        </ul>
      )}

      <form className={css.form} onSubmit={onSubmit} noValidate>
        <div className={css.fields}>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapCodeText">
              <FormattedMessage id="HeroDrop.shopCode.codeLabel" />
            </label>
            <input
              id="capeswapCodeText"
              className={css.textInput}
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck="false"
              maxLength={configFeatures22.shopCodeMaxLength + 4}
              value={code}
              onChange={e => setCode(e.target.value.toUpperCase())}
              aria-describedby="capeswapCodeTextHint"
            />
            <span id="capeswapCodeTextHint" className={css.note}>
              <FormattedMessage id="HeroDrop.shopCode.codeHint" values={textLimits} />
            </span>
          </div>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapCodePercent">
              <FormattedMessage id="HeroDrop.sale.percentLabel" />
            </label>
            <input
              id="capeswapCodePercent"
              className={css.textInput}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={percent}
              onChange={e => setPercent(e.target.value)}
              aria-describedby="capeswapCodePercentHint"
            />
            <span id="capeswapCodePercentHint" className={css.note}>
              <FormattedMessage id="HeroDrop.sale.percentHint" values={limits} />
            </span>
          </div>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapCodeEnd">
              <FormattedMessage id="HeroDrop.shopCode.endLabel" />
            </label>
            <input
              id="capeswapCodeEnd"
              className={css.textInput}
              type="date"
              value={endsAt}
              min={today()}
              onChange={e => setEndsAt(e.target.value)}
            />
          </div>
          <div className={css.field}>
            <label className={css.fieldLabel} htmlFor="capeswapCodeLimit">
              <FormattedMessage id="HeroDrop.shopCode.limitLabel" />
            </label>
            <input
              id="capeswapCodeLimit"
              className={css.textInput}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={limit}
              onChange={e => setLimit(e.target.value)}
              aria-describedby="capeswapCodeLimitHint"
            />
            <span id="capeswapCodeLimitHint" className={css.note}>
              <FormattedMessage id="HeroDrop.shopCode.limitHint" />
            </span>
          </div>
        </div>
        <div className={css.actions}>
          <PillButton type="submit" disabled={saving}>
            <FormattedMessage id="HeroDrop.shopCode.add" />
          </PillButton>
        </div>
        <p className={message?.bad ? css.error : css.note} role="status">
          {message ? <FormattedMessage id={message.id} values={textLimits} /> : null}
        </p>
      </form>
    </>
  );
};

/**
 * CapeSwap Shop sales and codes (22 features, 14): the seller's settings.
 *
 * @component
 * @returns {JSX.Element}
 */
const SalesPanel = () => (
  <section className={css.panel} aria-labelledby="capeswapSalesTitle">
    <h2 id="capeswapSalesTitle" className={css.panelTitle}>
      <FormattedMessage id="HeroDrop.sale.title" />
    </h2>
    <p className={css.text}>
      <FormattedMessage id="HeroDrop.sale.intro" />
    </p>
    <h3 className={css.subTitle}>
      <FormattedMessage id="HeroDrop.sale.saleTitle" />
    </h3>
    <SaleForm />
    <h3 className={css.subTitle}>
      <FormattedMessage id="HeroDrop.shopCode.title" />
    </h3>
    <p className={css.text}>
      <FormattedMessage
        id="HeroDrop.shopCode.intro"
        values={{ maxCodes: configFeatures22.shopMaxCodes }}
      />
    </p>
    <CodesForm />
  </section>
);

export default SalesPanel;
