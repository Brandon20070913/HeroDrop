import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { apiBaseUrl } from '../../util/api';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../util/capeswapLabels';
import labelsCore from '../../util/capeswapLabelsCore';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';

import NamedLink from '../NamedLink/NamedLink';
import { PrimaryButton, SecondaryButton } from '../Button/Button';

import css from './LabelCard.module.css';

const CARRIER_NAMES = { usps: 'USPS', ups: 'UPS' };

// The server's reasons that have their own message (HeroDrop.labels.failed.*)
const FAILURES = [
  'buyer-address',
  'ship-from-address',
  'no-rates',
  'rate-gone',
  'label-refused',
  'in-progress',
  'has-label',
  'no-ship-from',
  'no-ship-from-phone',
  'not-open',
  'not-us',
  'busy',
  'no-answer',
  'save',
  'setup',
  'field',
  'login',
  'too-valuable',
  'no-signature-rates',
  'extras-missing',
];

const failureOf = answer => {
  if (answer?.error === 'login') {
    return 'login';
  }
  if (answer?.error === 'setup-needed') {
    return 'setup';
  }
  if (answer?.error === 'limit-minute' || answer?.error === 'limit-day') {
    return 'busy';
  }
  if (answer?.reason === 'not-shipping') {
    return 'not-us';
  }
  return FAILURES.includes(answer?.reason) ? answer.reason : 'no-answer';
};

// The order again from Sharetribe, so the page (and "I've shipped this order") knows the label
const reloadOrder = txId => (dispatch, getState, sdk) =>
  sdk?.transactions
    ? sdk.transactions
        .show({ id: txId }, { expand: true })
        .then(response => dispatch(addMarketplaceEntities(response)))
        .catch(() => null)
    : Promise.resolve(null);

const money = (intl, cents) =>
  intl.formatNumber(cents / 100, { style: 'currency', currency: 'USD' });

// $500, $10,000
const wholeDollars = (intl, cents) =>
  intl.formatNumber(cents / 100, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

/**
 * The label file's address on this site's server (seller and admins only).
 */
export const labelFileUrl = txUuid =>
  `${apiBaseUrl()}/api/capeswap/labels/file?transactionId=${encodeURIComponent(txUuid)}`;

// Phones and Safari can't print a label file from a hidden frame: they open it in a new tab,
// where the browser's own Print or Share button prints it
const printsInNewTab = () => {
  if (typeof navigator === 'undefined') {
    return true;
  }
  const agent = navigator.userAgent || '';
  return (
    /android|iphone|ipad|ipod|mobile/i.test(agent) ||
    /^((?!chrome|chromium|edg|android).)*safari/i.test(agent)
  );
};

/**
 * Prints the label from a hidden frame on this site, or opens it in a new tab when the browser
 * can't (or when anything goes wrong).
 */
const printLabel = fileUrl => {
  const openInNewTab = () => window.open(fileUrl, '_blank', 'noopener,noreferrer');
  if (printsInNewTab()) {
    openInNewTab();
    return;
  }
  const old = document.getElementById('capeswap-label-print');
  if (old) {
    old.remove();
  }
  const frame = document.createElement('iframe');
  frame.id = 'capeswap-label-print';
  frame.title = 'label';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (e) {
      openInNewTab();
    }
  };
  frame.src = fileUrl;
  document.body.appendChild(frame);
};

/**
 * The bought label: what it is, Print label and Open label again, and what comes next.
 */
const BoughtLabel = ({ label, txUuid, shipsWithTracking }) => {
  const intl = useIntl();
  const fileUrl = labelFileUrl(txUuid);
  return (
    <>
      <p className={css.text}>
        <FormattedMessage
          id="HeroDrop.labels.bought.what"
          values={{ carrier: CARRIER_NAMES[label.carrier], service: label.service }}
        />
      </p>
      <p className={css.text}>
        <FormattedMessage
          id="HeroDrop.labels.bought.tracking"
          values={{ number: <strong className={css.number}>{label.trackingNumber}</strong> }}
        />
      </p>
      {label.costCents != null ? (
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.labels.bought.cost"
            values={{ amount: money(intl, label.costCents) }}
          />
        </p>
      ) : null}
      {label.extras ? (
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.labels.bought.extras"
            values={{
              insured: money(intl, label.extras.insuredCents || 0),
            }}
          />
          {label.extras.signatureCents != null && label.extras.insuranceCents != null ? (
            <>
              {' '}
              <FormattedMessage
                id="HeroDrop.labels.extras.adds"
                values={{
                  signature: money(intl, label.extras.signatureCents),
                  insurance: money(intl, label.extras.insuranceCents),
                }}
              />
            </>
          ) : null}
        </p>
      ) : null}
      {label.test ? (
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.labels.bought.testNote" />
        </p>
      ) : null}
      <div className={css.buttons}>
        <PrimaryButton className={css.button} type="button" onClick={() => printLabel(fileUrl)}>
          <FormattedMessage id="HeroDrop.labels.bought.print" />
        </PrimaryButton>
        <a className={css.secondaryLink} href={fileUrl} target="_blank" rel="noopener noreferrer">
          <FormattedMessage id="HeroDrop.labels.bought.openAgain" />
        </a>
      </div>
      <p className={css.next}>
        <FormattedMessage
          id={shipsWithTracking ? 'HeroDrop.labels.bought.next' : 'HeroDrop.labels.bought.nextChat'}
        />
      </p>
    </>
  );
};

/**
 * CapeSwap labels, Build 3: "Buy a label" on the seller's order page, for a paid order that
 * hasn't shipped yet.
 *
 * Prices are asked for only when the seller taps "See prices". The box size and weight start
 * from the listing (or the seller's last box) and can be changed. The bought label is saved on
 * the order by the server; the seller still taps "I've shipped this order" themselves, with
 * the carrier and tracking number filled in. Buying a label elsewhere and typing its number
 * still works as before.
 *
 * Shown only while CapeSwap labels are on. Sellers never see the label company's name.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transactionId the order's id (UUID)
 * @param {Object?} props.metadata the order's metadata
 * @param {Object?} props.protectedData the order's protected data
 * @param {Object?} props.listing the item sold
 * @param {boolean?} props.shipsWithTracking "I've shipped this order" opens the "Mark as
 *   shipped" window (launch basics, Build 5), where the number is filled in
 * @returns {JSX.Element|null}
 */
const LabelCard = props => {
  const { transactionId, metadata, protectedData, listing, shipsWithTracking = false } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const labelsOn = useCapeSwapLabels();
  const currentUser = useSelector(state => state.user?.currentUser);
  const privateData = currentUser?.attributes?.profile?.privateData;
  const starting = labelsCore.startingParcel(listing?.attributes?.publicData, privateData);

  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({
    lengthIn: starting.lengthIn,
    widthIn: starting.widthIn,
    heightIn: starting.heightIn,
    weightLb: starting.weightLb,
  });
  const [rates, setRates] = useState(null);
  // Build 4: { signature, insuredCents } when the item price is over $500
  const [extras, setExtras] = useState(null);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(null); // null, 'rates' or 'buy'
  const [failure, setFailure] = useState(null);
  const [justBought, setJustBought] = useState(null);

  if (!labelsOn || !transactionId) {
    return null;
  }
  const txUuid = transactionId.uuid || transactionId;
  const label = labelsCore.labelOf(metadata) || justBought;
  const country = `${protectedData?.shippingDetails?.address?.country || ''}`.toUpperCase();
  const shipFrom = labelsCore.shipFromOf(privateData);

  const title = (
    <h2 id="capeswap-label-title" className={css.title}>
      <FormattedMessage id="HeroDrop.labels.title" />
    </h2>
  );

  if (label) {
    return (
      <section className={css.root} aria-labelledby="capeswap-label-title">
        {title}
        <BoughtLabel label={label} txUuid={txUuid} shipsWithTracking={shipsWithTracking} />
      </section>
    );
  }

  if (country !== 'US') {
    return (
      <section className={css.root} aria-labelledby="capeswap-label-title">
        {title}
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.labels.usOnly" />
        </p>
      </section>
    );
  }

  if (!shipFrom) {
    return (
      <section className={css.root} aria-labelledby="capeswap-label-title">
        {title}
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.labels.intro" />
        </p>
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.labels.needShipFromPrinted"
            values={{
              link: (
                <NamedLink name="ShipFromPage" className={css.inlineLink}>
                  <FormattedMessage id="HeroDrop.labels.needShipFromLink" />
                </NamedLink>
              ),
            }}
          />
        </p>
      </section>
    );
  }

  // Saved before the phone was required: carriers need one before any label
  if (!labelsCore.hasShipFromPhone(shipFrom)) {
    return (
      <section className={css.root} aria-labelledby="capeswap-label-title">
        {title}
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.labels.intro" />
        </p>
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.labels.needShipFromPhone"
            values={{
              link: (
                <NamedLink name="ShipFromPage" className={css.inlineLink}>
                  <FormattedMessage id="HeroDrop.labels.needShipFromPhoneLink" />
                </NamedLink>
              ),
            }}
          />
        </p>
      </section>
    );
  }

  const boxOk = labelsCore.checkParcel(box).ok;

  const changeBox = (name, value) => {
    setBox({ ...box, [name]: value });
    // New box, new prices
    setRates(null);
    setPicked(null);
    setFailure(null);
  };

  const seePrices = () => {
    setBusy('rates');
    setFailure(null);
    setRates(null);
    setPicked(null);
    firstsFetch('/api/capeswap/labels/rates', { transactionId: txUuid, ...box }).then(answer => {
      setBusy(null);
      if (!answer.ok) {
        setFailure(failureOf(answer));
        return;
      }
      const list = Array.isArray(answer.rates) ? answer.rates : [];
      setExtras(answer.extras || null);
      setRates(list);
      setPicked(list[0]?.rateId || null);
    });
  };

  const buy = () => {
    setBusy('buy');
    setFailure(null);
    firstsFetch('/api/capeswap/labels/buy', { transactionId: txUuid, rateId: picked }).then(
      answer => {
        setBusy(null);
        if (!answer.ok) {
          setFailure(failureOf(answer));
          return;
        }
        setJustBought(answer.label || null);
        dispatch(reloadOrder(transactionId));
      }
    );
  };

  const pickedRate = (rates || []).find(r => r.rateId === picked) || null;
  const failureText = failure ? (
    <p className={css.error} role="alert">
      <FormattedMessage
        id={`HeroDrop.labels.failed.${failure}`}
        values={{ max: wholeDollars(intl, labelsCore.INSURANCE_MAX_CENTS) }}
      />
    </p>
  ) : null;

  return (
    <section className={css.root} aria-labelledby="capeswap-label-title">
      {title}
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.labels.intro" />
      </p>
      {!open ? (
        <div className={css.buttons}>
          <SecondaryButton className={css.button} type="button" onClick={() => setOpen(true)}>
            <FormattedMessage id="HeroDrop.labels.start" />
          </SecondaryButton>
        </div>
      ) : (
        <>
          <fieldset className={css.boxFields}>
            <legend className={css.subTitle}>
              <FormattedMessage id="HeroDrop.labels.box.title" />
            </legend>
            {starting.from ? (
              <p className={css.hint}>
                <FormattedMessage id={`HeroDrop.labels.box.from.${starting.from}`} />
              </p>
            ) : null}
            <div className={css.fourInputs}>
              {labelsCore.PARCEL_FIELDS.map(field => {
                const id = `capeswap-label-${field.name}`;
                const value = box[field.name];
                const wrong = value !== '' && !labelsCore.isParcelFieldOk(field.name, value);
                return (
                  <div key={field.name} className={css.inputWrap}>
                    <label className={css.inputLabel} htmlFor={id}>
                      <FormattedMessage id={`HeroDrop.labels.box.${field.name}`} />
                    </label>
                    <input
                      id={id}
                      className={classNames(css.input, { [css.inputWrong]: wrong })}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={value}
                      aria-invalid={wrong || undefined}
                      onChange={e => changeBox(field.name, e.target.value)}
                    />
                  </div>
                );
              })}
            </div>
            {!boxOk ? (
              <p className={css.hint}>
                <FormattedMessage
                  id="HeroDrop.labels.box.rule"
                  values={{
                    maxSide: labelsCore.PARCEL_FIELDS[0].max,
                    maxWeight: labelsCore.PARCEL_FIELDS[3].max,
                  }}
                />
              </p>
            ) : null}
          </fieldset>
          <div className={css.buttons}>
            <SecondaryButton
              className={css.button}
              type="button"
              onClick={seePrices}
              inProgress={busy === 'rates'}
              disabled={!boxOk || !!busy}
            >
              <FormattedMessage id="HeroDrop.labels.seePrices" />
            </SecondaryButton>
          </div>
          {rates && rates.length ? (
            <fieldset className={css.rates}>
              <legend className={css.subTitle}>
                <FormattedMessage id="HeroDrop.labels.rates.title" />
              </legend>
              {extras ? (
                <p className={css.hint}>
                  <FormattedMessage
                    id="HeroDrop.labels.extras.note"
                    values={{
                      limit: wholeDollars(intl, labelsCore.SIGNATURE_OVER_CENTS),
                      insured: money(intl, extras.insuredCents || 0),
                    }}
                  />
                </p>
              ) : null}
              {rates.map(rate => {
                const id = `capeswap-rate-${rate.rateId}`;
                return (
                  <div key={rate.rateId} className={css.rate}>
                    <input
                      id={id}
                      className={css.radio}
                      type="radio"
                      name="capeswap-label-rate"
                      value={rate.rateId}
                      checked={picked === rate.rateId}
                      onChange={() => setPicked(rate.rateId)}
                    />
                    <label className={css.rateLabel} htmlFor={id}>
                      <span className={css.rateName}>
                        {CARRIER_NAMES[rate.carrier]} {rate.service}
                      </span>
                      <span className={css.rateDays}>
                        {rate.days != null ? (
                          <FormattedMessage
                            id="HeroDrop.labels.rates.days"
                            values={{ days: rate.days }}
                          />
                        ) : (
                          rate.durationTerms
                        )}
                      </span>
                      <span className={css.ratePrice}>{money(intl, rate.amountCents)}</span>
                      {rate.signatureCents != null && rate.insuranceCents != null ? (
                        <span className={css.rateExtras}>
                          <FormattedMessage
                            id="HeroDrop.labels.extras.adds"
                            values={{
                              signature: money(intl, rate.signatureCents),
                              insurance: money(intl, rate.insuranceCents),
                            }}
                          />
                        </span>
                      ) : null}
                    </label>
                  </div>
                );
              })}
            </fieldset>
          ) : null}
          {pickedRate ? (
            <div className={css.buttons}>
              <PrimaryButton
                className={css.button}
                type="button"
                onClick={buy}
                inProgress={busy === 'buy'}
                disabled={!!busy}
              >
                <FormattedMessage
                  id="HeroDrop.labels.buy"
                  values={{ amount: money(intl, pickedRate.amountCents) }}
                />
              </PrimaryButton>
            </div>
          ) : null}
        </>
      )}
      {failureText}
    </section>
  );
};

export default LabelCard;
