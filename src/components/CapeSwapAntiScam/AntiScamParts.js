import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import * as scamCore from '../../util/capeswapAntiScamCore';
import { makeReturnLabel, saveWeight } from '../../util/capeswapAntiScam';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';
import sealedCss from '../CapeSwapSealed/CapeSwapSealed.module.css';
import css from './AntiScam.module.css';

/**
 * CapeSwap anti-scam layers: the parts the order page, the admin claims page and the evidence
 * page share. The words are CapeSwapAntiScam.* in en.json (drafts: TODO Brandon + lawyer review
 * before prod).
 */

const errorIdOf = code =>
  `CapeSwapAntiScam.error.${
    [
      'weight',
      'not-open',
      'busy',
      'box-needed',
      'box-field',
      'no-return-address',
      'no-return-address-phone',
      'no-rates',
      'no-signature-rates',
      'too-valuable',
      'setup-needed',
      'has-label',
    ].includes(code)
      ? code
      : 'failed'
  }`;

const ErrorLine = ({ code }) =>
  code ? (
    <p className={firstsCss.requestError} role="alert">
      <FormattedMessage id={errorIdOf(code)} />
    </p>
  ) : null;

const codeOf = got =>
  got?.reason === 'weight'
    ? 'weight'
    : got?.error === 'limit-minute' || got?.error === 'limit-day'
    ? 'busy'
    : got?.reason || got?.error || 'failed';

// ================ Layer 1: weights ================ //

const sourceId = source => `CapeSwapAntiScam.weight.source.${source}`;

/**
 * The loud warning when the return's weight is far from the outbound weight.
 *
 * @param {Object?} weights evidence.weights (seller and admin view)
 */
export const WeightWarning = ({ weights }) => {
  if (!weights?.weightMismatchFlag) {
    return null;
  }
  return (
    <div className={css.warning} role="alert">
      <span className={css.warningTitle}>
        <FormattedMessage id="CapeSwapAntiScam.weight.warningTitle" />
      </span>
      <FormattedMessage
        id="CapeSwapAntiScam.weight.warningText"
        values={{
          outbound: scamCore.weightText(weights.outboundWeightOz),
          returned: scamCore.weightText(weights.returnWeightOz),
          diff: scamCore.weightText(Math.abs(weights.diffOz || 0)),
          percent: weights.diffPercent,
        }}
      />
    </div>
  );
};

/**
 * Every saved weight, for admins and the evidence page.
 */
export const WeightList = ({ weights }) => {
  const intl = useIntl();
  const readings = weights?.readings || [];
  if (!readings.length) {
    return null;
  }
  return (
    <ul className={css.weights}>
      {readings.map(r => (
        <li key={`${r.side}-${r.source}`}>
          <FormattedMessage
            id="CapeSwapAntiScam.weight.reading"
            values={{
              source: intl.formatMessage({ id: sourceId(r.source) }),
              weight: scamCore.weightText(r.oz),
            }}
          />
        </li>
      ))}
    </ul>
  );
};

/**
 * One weight field and its save button (the seller's scale when a return arrives).
 */
export const WeightField = ({ id, labelId, hintId, transactionId, side, onSaved, savedOz }) => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const parsed = scamCore.parseWeightOz(value);
  const save = async () => {
    setBusy(true);
    setError(null);
    const got = await saveWeight({ transactionId, side, weight: value });
    setBusy(false);
    if (!got.ok) {
      setError(codeOf(got));
      return;
    }
    setValue('');
    if (onSaved) {
      onSaved(got.weights);
    }
  };
  return (
    <div className={sealedCss.field}>
      <label className={sealedCss.label} htmlFor={id}>
        <FormattedMessage id={labelId} />
      </label>
      {hintId ? (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id={hintId} />
        </p>
      ) : null}
      {Number.isFinite(savedOz) ? (
        <p className={sealedCss.success}>
          <FormattedMessage
            id="CapeSwapAntiScam.weight.saved"
            values={{ weight: scamCore.weightText(savedOz) }}
          />
        </p>
      ) : null}
      <div className={css.row}>
        <input
          id={id}
          className={`${sealedCss.input} ${css.small}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="2 lb 3 oz"
          value={value}
          onChange={e => setValue(e.target.value)}
        />
        <button
          type="button"
          className={firstsCss.requestSend}
          disabled={busy || parsed == null}
          onClick={save}
        >
          <FormattedMessage id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapAntiScam.weight.save'} />
        </button>
      </div>
      {value && parsed == null ? <ErrorLine code="weight" /> : <ErrorLine code={error} />}
    </div>
  );
};

/**
 * The seller weighs the returned box before opening it, and sees the warning.
 */
export const ArrivalWeight = ({ evidence, transactionId, onWeights }) => {
  if (!evidence?.antiScam?.weightMatch) {
    return null;
  }
  const weights = evidence.weights;
  const arrival = (weights?.readings || []).find(r => r.source === 'seller-arrival');
  return (
    <>
      <WeightWarning weights={weights} />
      <WeightField
        id="capeswap-return-weight"
        labelId="CapeSwapAntiScam.weight.arrivalLabel"
        hintId="CapeSwapAntiScam.weight.arrivalHint"
        transactionId={transactionId}
        side="return"
        savedOz={arrival ? arrival.oz : null}
        onSaved={onWeights}
      />
    </>
  );
};

// ================ Layer 2: numbers frozen at checkout ================ //

/**
 * The cert, edition and serial numbers saved on the order at checkout.
 *
 * @param {Object?} numbers lockedNumbersStateOf(...) or evidence.lockedNumbers
 * @param {string?} noteId a line under them
 */
export const LockedNumbersCard = ({ numbers, noteId = 'CapeSwapAntiScam.numbers.note' }) => {
  const intl = useIntl();
  if (!numbers) {
    return null;
  }
  const rows = [
    numbers.certNumber
      ? [
          'cert',
          numbers.certCompany ? `${numbers.certCompany} ${numbers.certNumber}` : numbers.certNumber,
        ]
      : null,
    Number.isFinite(numbers.editionNumber)
      ? ['edition', scamCore.editionText(numbers.editionNumber, numbers.editionSize)]
      : null,
    numbers.serialOrBarcode ? ['serial', numbers.serialOrBarcode] : null,
  ].filter(Boolean);
  if (!rows.length) {
    return null;
  }
  return (
    <section className={css.numbers}>
      <h4 className={css.numbersTitle}>
        <FormattedMessage id="CapeSwapAntiScam.numbers.title" />
      </h4>
      <dl className={css.numbersList}>
        {rows.map(([kind, value]) => (
          <React.Fragment key={kind}>
            <dt>{intl.formatMessage({ id: `CapeSwapAntiScam.numbers.${kind}` })}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {noteId ? (
        <p className={css.numbersNote}>
          <FormattedMessage
            id={noteId}
            values={{
              date: numbers.lockedAt
                ? intl.formatDate(new Date(numbers.lockedAt), {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : '',
            }}
          />
        </p>
      ) : null}
    </section>
  );
};

// ================ Layer 4: CapeSwap return labels ================ //

const BOX_FIELDS = ['lengthIn', 'widthIn', 'heightIn', 'weightLb'];

/**
 * The seller makes the CapeSwap return label (no upload, no typed tracking). When the order has
 * no box to use, the seller types its size and weight.
 */
export const ReturnLabelMaker = ({ evidence, transactionId, onEvidence }) => {
  const intl = useIntl();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [askBox, setAskBox] = useState(false);
  const [box, setBox] = useState({ lengthIn: '', widthIn: '', heightIn: '', weightLb: '' });
  const label = evidence?.returnLabel;
  if (label?.capeswap) {
    return (
      <p className={sealedCss.success}>
        <FormattedMessage
          id="CapeSwapAntiScam.returnLabel.made"
          values={{
            carrier: `${label.capeswap.carrier || ''}`.toUpperCase(),
            test: label.capeswap.test ? 'yes' : 'no',
          }}
        />{' '}
        {label.url ? (
          <a className={sealedCss.link} href={label.url} target="_blank" rel="noopener noreferrer">
            <FormattedMessage id="CapeSwapSealed.return.labelOpen" />
          </a>
        ) : null}
      </p>
    );
  }
  const make = async () => {
    setBusy(true);
    setError(null);
    const got = await makeReturnLabel({ transactionId, parcel: askBox ? box : null });
    setBusy(false);
    if (!got.ok) {
      const code = codeOf(got);
      if (code === 'box-needed') {
        setAskBox(true);
      }
      setError(code);
      return;
    }
    onEvidence(got.evidence);
  };
  return (
    <>
      <p className={firstsCss.checkoutHint}>
        <FormattedMessage id="CapeSwapAntiScam.returnLabel.hint" />
      </p>
      {askBox ? (
        <div className={css.boxFields}>
          {BOX_FIELDS.map(name => (
            <div key={name} className={sealedCss.field}>
              <label className={sealedCss.label} htmlFor={`capeswap-return-box-${name}`}>
                {intl.formatMessage({ id: `CapeSwapAntiScam.returnLabel.box.${name}` })}
              </label>
              <input
                id={`capeswap-return-box-${name}`}
                className={sealedCss.input}
                type="text"
                inputMode="decimal"
                value={box[name]}
                onChange={e => setBox({ ...box, [name]: e.target.value })}
              />
            </div>
          ))}
        </div>
      ) : null}
      <div className={firstsCss.requestButtons}>
        <button type="button" className={firstsCss.requestSend} disabled={busy} onClick={make}>
          <FormattedMessage
            id={busy ? 'CapeSwapAntiScam.returnLabel.making' : 'CapeSwapAntiScam.returnLabel.make'}
          />
        </button>
      </div>
      <ErrorLine code={error} />
    </>
  );
};

/**
 * The buyer prints the CapeSwap label, drops the box off, and says so. The weight on the
 * drop-off receipt is optional (layer 1).
 */
export const DropOffPart = ({ evidence, busy, onShipped }) => {
  const [weight, setWeight] = useState('');
  const label = evidence?.returnLabel;
  const weightOn = !!evidence?.antiScam?.weightMatch;
  const parsed = scamCore.parseWeightOz(weight);
  const weightBad = weightOn && weight.trim() !== '' && parsed == null;
  return (
    <>
      {label?.url ? (
        <p className={firstsCss.headsUpLine}>
          <a className={sealedCss.link} href={label.url} target="_blank" rel="noopener noreferrer">
            <FormattedMessage id="CapeSwapAntiScam.returnLabel.print" />
          </a>
        </p>
      ) : null}
      <p className={firstsCss.checkoutHint}>
        <FormattedMessage id="CapeSwapAntiScam.returnLabel.dropOffHint" />
      </p>
      {weightOn ? (
        <div className={sealedCss.field}>
          <label className={sealedCss.label} htmlFor="capeswap-dropoff-weight">
            <FormattedMessage id="CapeSwapAntiScam.weight.receiptLabel" />
          </label>
          <input
            id="capeswap-dropoff-weight"
            className={`${sealedCss.input} ${css.small}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="2 lb 3 oz"
            value={weight}
            onChange={e => setWeight(e.target.value)}
          />
          {weightBad ? <ErrorLine code="weight" /> : null}
        </div>
      ) : null}
      <div className={firstsCss.requestButtons}>
        <button
          type="button"
          className={firstsCss.requestSend}
          disabled={!!busy || weightBad}
          onClick={() => onShipped(weightOn && parsed != null ? { weight } : {})}
        >
          <FormattedMessage
            id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapAntiScam.returnLabel.droppedOff'}
          />
        </button>
      </div>
    </>
  );
};
