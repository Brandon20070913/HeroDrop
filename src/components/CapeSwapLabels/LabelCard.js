import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { apiBaseUrl } from '../../util/api';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../util/capeswapLabels';
import labelsCore from '../../util/capeswapLabelsCore';
import configLabels from '../../config/configCapeSwapLabels';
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
  // Anti-scam layer 3: the order is held for CapeSwap's review
  'account-review',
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
  // Seller pays: "Buy a label" is paused while the seller owes the limit or more
  'owed-limit',
  'owed-unknown',
  // Protection suite: the buyer's bank froze the order; a label-only order keeps its label
  'bank-dispute',
];

export const LABEL_CARD_ID = 'capeswap-label-card';

/**
 * Protection suite 3.1: "I've shipped this order" leads here while the order has no label yet.
 */
export const showLabelCard = () => {
  const el = typeof document !== 'undefined' ? document.getElementById(LABEL_CARD_ID) : null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  }
};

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
 * Seller pays (December 16, 2026): what happens to this label's cost. It comes off the seller's
 * next sale (only while the payout deduction is switched on; otherwise nothing shows).
 */
const OwedOnLabel = ({ owedOnLabel }) => {
  const intl = useIntl();
  if (!owedOnLabel || !(owedOnLabel.chargeCents > 0)) {
    return null;
  }
  const { chargeCents, remainingCents } = owedOnLabel;
  const id =
    remainingCents >= chargeCents
      ? 'HeroDrop.labels.owed.thisLabel'
      : remainingCents > 0
      ? 'HeroDrop.labels.owed.thisLabelPart'
      : 'HeroDrop.labels.owed.thisLabelPaid';
  return (
    <p className={css.text}>
      <FormattedMessage
        id={id}
        values={{ amount: money(intl, chargeCents), left: money(intl, remainingCents) }}
      />
    </p>
  );
};

/**
 * Seller pays: "Cancel label", for a label the seller didn't use (only while the payout
 * deduction is on). It asks first.
 */
const CancelLabel = ({ txUuid, onCancelled }) => {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const cancel = () => {
    setBusy(true);
    setFailure(null);
    firstsFetch('/api/capeswap/labels/cancel', { transactionId: txUuid }).then(answer => {
      setBusy(false);
      if (answer.ok && answer.refund) {
        onCancelled(answer.refund);
        return;
      }
      setFailure(answer.reason === 'cancel-refused' ? 'refused' : 'failed');
    });
  };

  if (!asking) {
    return (
      <p className={css.hint}>
        <button type="button" className={css.inlineButton} onClick={() => setAsking(true)}>
          <FormattedMessage id="HeroDrop.labels.cancel.button" />
        </button>
      </p>
    );
  }
  return (
    <>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.labels.cancel.confirmText" />
      </p>
      <div className={css.buttons}>
        <SecondaryButton
          className={css.button}
          type="button"
          onClick={cancel}
          inProgress={busy}
          disabled={busy}
        >
          <FormattedMessage id="HeroDrop.labels.cancel.confirm" />
        </SecondaryButton>
        <SecondaryButton
          className={css.button}
          type="button"
          onClick={() => setAsking(false)}
          disabled={busy}
        >
          <FormattedMessage id="HeroDrop.labels.cancel.keep" />
        </SecondaryButton>
      </div>
      {failure ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.labels.cancel.${failure}`} />
        </p>
      ) : null}
    </>
  );
};

// Seller pays: a cancelled label's state (the label company's refund status)
const CANCELLED_MESSAGES = {
  QUEUED: 'HeroDrop.labels.cancel.asked',
  PENDING: 'HeroDrop.labels.cancel.asked',
  SUCCESS: 'HeroDrop.labels.cancel.refunded',
  ERROR: 'HeroDrop.labels.cancel.turnedDown',
};

/**
 * The bought label: what it is, Print label and Open label again, and what comes next. A
 * cancelled label says where its refund is instead, and can't be printed.
 */
const BoughtLabel = ({
  label,
  txUuid,
  shipsWithTracking,
  owedOnLabel,
  refund,
  cancelArea,
  extras = [],
}) => {
  const intl = useIntl();
  const fileUrl = labelFileUrl(txUuid);
  const extraCents = extras.reduce((sum, e) => sum + e.cents, 0);
  const notes = extras.map(e => e.note).filter(n => !!n);
  // Seller pays: what the carrier charged after the label was bought, and CapeSwap's notes
  const extraArea =
    extraCents > 0 ? (
      <>
        <p className={css.text}>
          <FormattedMessage
            id="HeroDrop.labels.extra.charged"
            values={{ amount: money(intl, extraCents) }}
          />
        </p>
        {notes.map((n, i) => (
          <p key={`note-${i}`} className={css.hint}>
            <FormattedMessage id="HeroDrop.labels.extra.note" values={{ note: n }} />
          </p>
        ))}
      </>
    ) : null;
  const what = (
    <>
      <p className={css.text}>
        <FormattedMessage
          id="HeroDrop.labels.bought.what"
          values={{ carrier: CARRIER_NAMES[label.carrier], service: label.service }}
        />
      </p>
      {extraArea}
    </>
  );
  if (refund) {
    return (
      <>
        {what}
        <p className={css.text}>
          <FormattedMessage id={CANCELLED_MESSAGES[refund.status]} />
        </p>
        <OwedOnLabel owedOnLabel={owedOnLabel} />
        {refund.status !== 'ERROR' ? (
          <p className={css.next}>
            <FormattedMessage id="HeroDrop.labels.cancel.shipOther" />
          </p>
        ) : null}
      </>
    );
  }
  return (
    <>
      {what}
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
          {label.extras.insuredCents == null ? (
            <FormattedMessage id="CapeSwapProtection.order.label.hasSignature" />
          ) : (
            <FormattedMessage
              id="HeroDrop.labels.bought.extras"
              values={{
                insured: money(intl, label.extras.insuredCents || 0),
              }}
            />
          )}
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
      <OwedOnLabel owedOnLabel={owedOnLabel} />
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
      {cancelArea}
    </>
  );
};

// "About 2 days", or the carrier's own words when it gives no number of days
const DaysOf = ({ rate }) =>
  rate.days != null ? (
    <FormattedMessage id="HeroDrop.labels.rates.days" values={{ days: rate.days }} />
  ) : (
    rate.durationTerms || null
  );

// "Signature adds $4.15. Insurance adds $62.81." (Build 4, over $500)
const ExtrasOf = ({ rate, className }) => {
  const intl = useIntl();
  // Protection suite 3.2: a signature without insurance
  if (rate.signatureCents != null && rate.insuranceCents == null) {
    return (
      <span className={className}>
        <FormattedMessage
          id="CapeSwapProtection.order.label.signatureAdds"
          values={{ signature: money(intl, rate.signatureCents) }}
        />
      </span>
    );
  }
  return rate.signatureCents != null && rate.insuranceCents != null ? (
    <span className={className}>
      <FormattedMessage
        id="HeroDrop.labels.extras.adds"
        values={{
          signature: money(intl, rate.signatureCents),
          insurance: money(intl, rate.insuranceCents),
        }}
      />
    </span>
  ) : null;
};

/**
 * What the buyer paid for shipping next to the label price, and the difference. A label that
 * costs more than the buyer paid is said clearly, before buying.
 */
const BuyerPaid = ({ buyerPaidCents, rate }) => {
  const intl = useIntl();
  const compared = labelsCore.compareToBuyerPaid(buyerPaidCents, rate.amountCents);
  if (!compared) {
    return null;
  }
  const values = {
    paid: money(intl, buyerPaidCents),
    label: money(intl, rate.amountCents),
    difference: money(intl, compared.cents),
  };
  return compared.kind === 'more' ? (
    <p className={css.warning}>
      <FormattedMessage id="HeroDrop.labels.buyerPaid.more" values={values} />
    </p>
  ) : (
    <p className={css.text}>
      <FormattedMessage id={`HeroDrop.labels.buyerPaid.${compared.kind}`} values={values} />
    </p>
  );
};

/**
 * CapeSwap labels, Build 3: "Buy a label" on the seller's order page, for a paid order that
 * hasn't shipped yet.
 *
 * Prices are asked for only when the seller opens the label box ("Buy a label"), never when the
 * page loads. The box size and weight come from the listing, or else from the Shipping price
 * helper for the listing; a listing without either asks the seller once (the server then saves
 * them on the listing), starting from the seller's last box when there is one. The box shows
 * next to "Buy a label" and "Buy label", with "Change" beside it. The cheapest price that fits
 * the label rules shows as "Our pick", with what the buyer paid for shipping next to it.
 * "Change" fixes the box and picks again, "See
 * other options" shows the other prices, and "Use my own label" closes the box. The bought label
 * is saved on the order by the server; the seller still taps "I've shipped this order"
 * themselves, with the carrier and tracking number filled in. Buying a label elsewhere and
 * typing its number still works as before.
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
 * @param {boolean?} props.labelOnly protection suite 3.1: the order ships on a CapeSwap label
 *   only, so there is no "Use my own label"
 * @returns {JSX.Element|null}
 */
const LabelCard = props => {
  const {
    transactionId,
    metadata,
    protectedData,
    listing,
    shipsWithTracking = false,
    labelOnly = false,
  } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const labelsOn = useCapeSwapLabels();
  const currentUser = useSelector(state => state.user?.currentUser);
  const privateData = currentUser?.attributes?.profile?.privateData;
  const starting = labelsCore.startingParcel(listing?.attributes?.publicData, privateData);

  const [open, setOpen] = useState(false);
  // The box form is showing (a listing with no box, "Change", or prices that failed)
  const [editing, setEditing] = useState(false);
  const [box, setBox] = useState({
    lengthIn: starting.lengthIn,
    widthIn: starting.widthIn,
    heightIn: starting.heightIn,
    weightLb: starting.weightLb,
  });
  const [rates, setRates] = useState(null);
  // Build 4: { signature, insuredCents } when the item price is over $500
  const [extras, setExtras] = useState(null);
  const [pickId, setPickId] = useState(null);
  const [picked, setPicked] = useState(null);
  const [buyerPaidCents, setBuyerPaidCents] = useState(null);
  const [boxSaved, setBoxSaved] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [ownLabel, setOwnLabel] = useState(false);
  const [busy, setBusy] = useState(null); // null, 'rates' or 'buy'
  const [failure, setFailure] = useState(null);
  const [justBought, setJustBought] = useState(null);
  // Seller pays: { owedCents, creditCents, thisLabel, thisRefund } from the server, only while
  // the payout deduction is on
  const [owed, setOwed] = useState(null);
  const [justCancelled, setJustCancelled] = useState(null);

  const txUuid = transactionId ? transactionId.uuid || transactionId : null;
  const hasLabel = !!(labelsCore.labelOf(metadata) || justBought);
  // Read once there is a label, or once the seller has asked for prices (never on a page load
  // before that), and again after the seller cancels the label
  const wantsOwed = !!(labelsOn && txUuid && (hasLabel || (rates && rates.length > 0)));
  useEffect(() => {
    if (!wantsOwed) {
      return undefined;
    }
    let live = true;
    firstsFetch(`/api/capeswap/labels/owed?transactionId=${encodeURIComponent(txUuid)}`).then(
      answer => {
        if (live && answer.ok && Number.isInteger(answer.owedCents)) {
          setOwed({
            owedCents: answer.owedCents,
            creditCents: Number.isInteger(answer.creditCents) ? answer.creditCents : 0,
            thisLabel: answer.thisLabel || null,
            thisRefund: labelsCore.refundOf({ capeswapLabelRefund: answer.thisRefund }),
          });
        }
      }
    );
    return () => {
      live = false;
    };
  }, [wantsOwed, txUuid, hasLabel, justCancelled]);

  if (!labelsOn || !transactionId) {
    return null;
  }
  const label = labelsCore.labelOf(metadata) || justBought;
  const country = `${protectedData?.shippingDetails?.address?.country || ''}`.toUpperCase();
  const shipFrom = labelsCore.shipFromOf(privateData);

  // tabIndex: "I've shipped this order" brings the seller here (showLabelCard)
  const rootProps = {
    id: LABEL_CARD_ID,
    className: css.root,
    tabIndex: -1,
    'aria-labelledby': 'capeswap-label-title',
  };
  const title = (
    <h2 id="capeswap-label-title" className={css.title}>
      <FormattedMessage id="HeroDrop.labels.title" />
    </h2>
  );

  if (label) {
    // Seller pays: the newest first (just cancelled here, then as the server last read it)
    const refund = justCancelled || owed?.thisRefund || labelsCore.refundOf(metadata);
    const cancelArea =
      owed && !refund && !labelOnly ? (
        <CancelLabel
          txUuid={txUuid}
          onCancelled={next => {
            const cancelled = labelsCore.refundOf({ capeswapLabelRefund: next });
            // Until the new read: a cancelled label isn't owed (one the carrier found used is)
            if (cancelled?.status !== 'ERROR') {
              setOwed(current => (current ? { ...current, thisLabel: null } : current));
            }
            setJustCancelled(cancelled);
            dispatch(reloadOrder(transactionId));
          }}
        />
      ) : owed && !refund ? (
        <p className={css.hint}>
          <FormattedMessage id="CapeSwapProtection.order.label.noCancel" />
        </p>
      ) : null;
    return (
      <section {...rootProps}>
        {title}
        <BoughtLabel
          label={label}
          txUuid={txUuid}
          shipsWithTracking={shipsWithTracking}
          owedOnLabel={owed?.thisLabel || null}
          refund={refund}
          cancelArea={cancelArea}
          extras={owed ? labelsCore.extraChargesOf(metadata) : []}
        />
      </section>
    );
  }

  if (country !== 'US') {
    return (
      <section {...rootProps}>
        {title}
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.labels.usOnly" />
        </p>
      </section>
    );
  }

  if (!shipFrom) {
    return (
      <section {...rootProps}>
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
      <section {...rootProps}>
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
  const listingHasBox = starting.from === 'listing';
  // A box known without asking: the listing's, or the Shipping price helper's for the listing
  const boxKnown = starting.from === 'listing' || starting.from === 'helper';
  // The listing gets the box the seller answers with (not the helper's box as it is)
  const willSaveBox =
    !listingHasBox &&
    !boxSaved &&
    !(starting.from === 'helper' && labelsCore.sameParcel(box, starting));

  const clearPrices = () => {
    setRates(null);
    setPickId(null);
    setPicked(null);
    setShowOthers(false);
  };

  const changeBox = (name, value) => {
    setBox({ ...box, [name]: value });
    // New box, new prices
    clearPrices();
    setFailure(null);
  };

  // Asks for prices for this box. They come back with "Our pick" and what the buyer paid.
  const askPrices = forBox => {
    setBusy('rates');
    setFailure(null);
    clearPrices();
    firstsFetch('/api/capeswap/labels/rates', { transactionId: txUuid, ...forBox }).then(answer => {
      setBusy(null);
      if (!answer.ok) {
        setFailure(failureOf(answer));
        // The box form, to fix the box or try again
        setEditing(true);
        return;
      }
      const list = Array.isArray(answer.rates) ? answer.rates : [];
      const pick = list.find(r => r.rateId === answer.pickId) || null;
      setExtras(answer.extras || null);
      setRates(list);
      setPickId(pick?.rateId || null);
      // No pick (only services kept out of it, such as Media Mail): no "Our pick"; the list
      // shows with the first price chosen, as "Your choice"
      setPicked(pick?.rateId || list[0]?.rateId || null);
      setShowOthers(!pick && list.length > 1);
      setBuyerPaidCents(Number.isInteger(answer.buyerPaidCents) ? answer.buyerPaidCents : null);
      if (answer.boxSaved) {
        setBoxSaved(true);
      }
      setEditing(false);
    });
  };

  // "Buy a label": with the listing's box (or the helper's) the prices are asked for at once;
  // without one the seller fills in the box first
  const openBox = () => {
    setOpen(true);
    setOwnLabel(false);
    setFailure(null);
    if (boxKnown && boxOk) {
      setEditing(false);
      askPrices(box);
    } else {
      setEditing(true);
    }
  };

  // "Change" (also before the label box is open: the box form, no prices asked yet)
  const startChange = () => {
    clearPrices();
    setFailure(null);
    setOwnLabel(false);
    setOpen(true);
    setEditing(true);
  };

  const useOwnLabel = () => {
    clearPrices();
    setFailure(null);
    setEditing(false);
    setOpen(false);
    setOwnLabel(true);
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
        values={{
          max: wholeDollars(intl, labelsCore.INSURANCE_MAX_CENTS),
          limit: wholeDollars(intl, configLabels.payoutDeduction.owedLimitCents),
        }}
      />
    </p>
  ) : null;

  const ownLabelButton = labelOnly ? null : (
    <SecondaryButton className={css.button} type="button" onClick={useOwnLabel} disabled={!!busy}>
      <FormattedMessage id="HeroDrop.labels.ownLabel" />
    </SecondaryButton>
  );

  const boxForm = (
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
        {willSaveBox ? (
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.labels.box.savedToListingNext" />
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
          onClick={() => askPrices(box)}
          inProgress={busy === 'rates'}
          disabled={!boxOk || !!busy}
        >
          <FormattedMessage id="HeroDrop.labels.seePrices" />
        </SecondaryButton>
        {ownLabelButton}
      </div>
    </>
  );

  // The box the label is for, with "Change": next to "Buy a label" and "Buy label"
  const boxLine = (
    <div className={css.boxLine}>
      <p className={css.boxText}>
        <FormattedMessage
          id="HeroDrop.labels.box.summary"
          values={{
            length: box.lengthIn,
            width: box.widthIn,
            height: box.heightIn,
            weight: box.weightLb,
          }}
        />{' '}
        <button type="button" className={css.inlineButton} onClick={startChange} disabled={!!busy}>
          <FormattedMessage id="HeroDrop.labels.change" />
        </button>
      </p>
      {boxSaved ? (
        <p className={css.hint}>
          <FormattedMessage id="HeroDrop.labels.box.savedToListing" />
        </p>
      ) : null}
    </div>
  );

  const prices =
    rates && rates.length && pickedRate ? (
      <>
        {extras ? (
          <p className={css.hint}>
            {extras.insuredCents == null ? (
              <FormattedMessage id="CapeSwapProtection.order.label.signatureNote" />
            ) : (
              <FormattedMessage
                id="HeroDrop.labels.extras.note"
                values={{
                  limit: wholeDollars(intl, labelsCore.SIGNATURE_OVER_CENTS),
                  insured: money(intl, extras.insuredCents || 0),
                }}
              />
            )}
          </p>
        ) : null}
        <div className={css.pick}>
          <h3 className={css.subTitle}>
            <FormattedMessage
              id={picked === pickId ? 'HeroDrop.labels.pick.title' : 'HeroDrop.labels.pick.chosen'}
            />
          </h3>
          <div className={css.pickBody}>
            <span className={css.rateName}>
              {CARRIER_NAMES[pickedRate.carrier]} {pickedRate.service}
            </span>
            <span className={css.rateDays}>
              <DaysOf rate={pickedRate} />
            </span>
            <span className={css.ratePrice}>{money(intl, pickedRate.amountCents)}</span>
            <ExtrasOf rate={pickedRate} className={css.rateExtras} />
          </div>
          <BuyerPaid buyerPaidCents={buyerPaidCents} rate={pickedRate} />
        </div>
        {owed ? (
          <p className={css.hint}>
            <FormattedMessage
              id={
                owed.owedCents > 0
                  ? 'HeroDrop.labels.owed.beforeWithOwed'
                  : owed.creditCents > 0
                  ? 'HeroDrop.labels.owed.beforeWithCredit'
                  : 'HeroDrop.labels.owed.before'
              }
              values={{
                amount: money(intl, owed.owedCents),
                credit: money(intl, owed.creditCents),
              }}
            />
          </p>
        ) : null}
        <div className={css.buyRow}>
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
          {boxLine}
        </div>
        <div className={css.buttons}>
          {rates.length > 1 ? (
            <SecondaryButton
              className={css.button}
              type="button"
              onClick={() => setShowOthers(!showOthers)}
              disabled={!!busy}
              aria-expanded={showOthers}
            >
              <FormattedMessage
                id={showOthers ? 'HeroDrop.labels.others.hide' : 'HeroDrop.labels.others.show'}
              />
            </SecondaryButton>
          ) : null}
          {ownLabelButton}
        </div>
        {showOthers ? (
          <fieldset className={css.rates}>
            <legend className={css.subTitle}>
              <FormattedMessage id="HeroDrop.labels.others.title" />
            </legend>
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
                      {rate.rateId === pickId ? (
                        <span className={css.pickTag}>
                          <FormattedMessage id="HeroDrop.labels.pick.title" />
                        </span>
                      ) : null}
                    </span>
                    <span className={css.rateDays}>
                      <DaysOf rate={rate} />
                    </span>
                    <span className={css.ratePrice}>{money(intl, rate.amountCents)}</span>
                    <ExtrasOf rate={rate} className={css.rateExtras} />
                  </label>
                </div>
              );
            })}
          </fieldset>
        ) : null}
      </>
    ) : null;

  return (
    <section {...rootProps}>
      {title}
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.labels.intro" />
      </p>
      {labelOnly ? (
        <p className={css.text}>
          <FormattedMessage id="CapeSwapProtection.order.label.only" />
        </p>
      ) : null}
      {!open ? (
        <>
          {ownLabel ? (
            <p className={css.hint}>
              <FormattedMessage id="HeroDrop.labels.ownLabelNote" />
            </p>
          ) : null}
          <div className={css.buyRow}>
            <SecondaryButton className={css.button} type="button" onClick={openBox}>
              <FormattedMessage id="HeroDrop.labels.start" />
            </SecondaryButton>
            {boxKnown && boxOk ? boxLine : null}
          </div>
        </>
      ) : editing ? (
        boxForm
      ) : (
        <div className={css.priceArea}>
          {/* Until there is a "Buy label" button, the box shows on its own */}
          {prices ? null : boxLine}
          {busy === 'rates' ? (
            <p className={css.hint} role="status">
              <FormattedMessage id="HeroDrop.labels.rates.loading" />
            </p>
          ) : null}
          {prices}
        </div>
      )}
      {failureText}
    </section>
  );
};

export default LabelCard;
