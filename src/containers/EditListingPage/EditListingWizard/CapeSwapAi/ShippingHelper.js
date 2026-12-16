import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { formatMoney } from '../../../../util/currency';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { firstsFetch } from '../../../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../../../util/capeswapLabels';
import labelsCore from '../../../../util/capeswapLabelsCore';
import {
  shippingSettings,
  shippingEstimate,
  needsSignature,
  rememberedShipping,
  rememberShipping,
  boxFitting,
} from '../../../../util/capeswapShipping';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';
import { NamedLink } from '../../../../components';

import css from './ShippingHelper.module.css';

const { Money } = sdkTypes;

const CUSTOM = 'custom';
const SIDES = ['lengthIn', 'widthIn', 'heightIn'];
const CARRIER_NAMES = { usps: 'USPS', ups: 'UPS' };
const MAX_SIDE = labelsCore.PARCEL_FIELDS[0].max;

// The label price couldn't be had: why, for the message (the rate table shows instead)
const LABEL_FAILURES = ['too-valuable', 'no-ship-from', 'no-ship-from-phone', 'field'];
const labelFailureOf = answer => {
  const reason = answer?.reason;
  return LABEL_FAILURES.includes(reason) ? reason : 'other';
};

const sidesOfBox = (box, own) => {
  if (box === CUSTOM) {
    return SIDES.map(k => own[k]);
  }
  const preset = shippingSettings.boxes.find(b => b.id === box);
  return (preset && labelsCore.insidesOf(preset.inches)) || ['', '', ''];
};

const parcelOf = (box, own, weight) => {
  const [lengthIn, widthIn, heightIn] = sidesOfBox(box, own);
  return { lengthIn, widthIn, heightIn, weightLb: weight };
};

const money = (intl, cents) => formatMoney(intl, new Money(cents, 'USD'));

/**
 * CapeSwap feature 10, Shipping price helper: the AI suggests the box and weight for the item,
 * and the seller can change both, pick a flat box, or type their own box size. Nothing changes
 * until Use this price; then the box size and weight also fill the listing's empty "Shipping box
 * size and weight". The box and weight are remembered for the next listing.
 *
 * The price: while CapeSwap labels are on and the seller has a Ship from address, what a
 * CapeSwap label for the box costs to the far side of the lower 48 states, asked for only when
 * the seller asks (Get CapeSwap label price, or Suggest box and weight) and saved on the listing,
 * so the same box isn't priced twice. Otherwise (or when that fails) the rate table
 * (config/configCapeSwapShipping.js) gives the estimate, as before. Over $500 the price includes
 * signature confirmation and insurance, and the seller is reminded.
 *
 * @param {Object} props
 * @param {Object} props.listing the listing being edited
 * @param {Function} props.onApply (cents, parcel) => boolean: the price, and the box size and
 *   weight ({ lengthIn, widthIn, heightIn, weightLb } numbers, or null); true when the box was
 *   filled in too
 */
const ShippingHelper = ({ listing, onApply }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const labelsOn = useCapeSwapLabels();
  const currentUser = useSelector(state => state.user?.currentUser);
  const remembered = rememberedShipping(currentUser);
  const price = listing?.attributes?.price || null;
  const itemPriceCents = price && price.currency === 'USD' ? price.amount : null;

  const [box, setBox] = useState(remembered?.box || 'medium');
  const [own, setOwn] = useState(
    SIDES.reduce(
      (all, k) => ({ ...all, [k]: remembered?.box === CUSTOM ? `${remembered[k]}` : '' }),
      {}
    )
  );
  const [weight, setWeight] = useState(remembered ? `${remembered.weightPounds}` : '1');
  const [state, setState] = useState({ status: remembered ? 'remembered' : 'idle' });
  const [used, setUsed] = useState(null); // null, 'price' or 'withBox'
  // CapeSwap label price: { status: 'idle'|'working'|'failed', answer, failure }
  const [label, setLabel] = useState({ status: 'idle', answer: null, failure: null });

  const overLimit = needsSignature(price);
  const shipFrom = labelsCore.shipFromOf(currentUser?.attributes?.profile?.privateData);
  const shipFromReady = !!shipFrom && labelsCore.hasShipFromPhone(shipFrom);
  const tooValuable = labelsCore.isTooValuableToInsure(itemPriceCents);
  const labelMode = labelsOn && !!listing?.id;

  const keyFor = parcel =>
    labelsCore.estimateKeyOf({
      parcel,
      insuredCents: overLimit ? itemPriceCents : null,
      zip: shipFrom?.zip,
    });
  const answerFor = key =>
    (label.answer && key && label.answer.key === key ? label.answer : null) ||
    labelsCore.savedEstimate(listing?.attributes?.privateData, key);

  const parcel = parcelOf(box, own, weight);
  const checked = labelsCore.checkParcel(parcel);
  const key = keyFor(parcel);
  const labelAnswer = labelMode && shipFromReady ? answerFor(key) : null;
  // The rate table: while labels are off, without a Ship from address, or when the label price
  // couldn't be had
  const useTable =
    !labelMode || !shipFromReady || tooValuable || (label.status === 'failed' && !labelAnswer);

  const tableBox = box === CUSTOM ? (checked.ok ? boxFitting(sidesOfBox(box, own)) : null) : box;
  const tableEstimate = tableBox
    ? shippingEstimate({ box: tableBox, weightPounds: Number(weight), price })
    : null;
  const cents = useTable ? tableEstimate?.cents : labelAnswer?.cents;

  const changed = () => {
    setUsed(null);
    setLabel(l => ({ status: 'idle', answer: l.answer, failure: null }));
  };

  // Asks for the CapeSwap label price for a box (only when the seller asks)
  const getLabelPrice = forParcel => {
    if (answerFor(keyFor(forParcel)) || !labelsCore.checkParcel(forParcel).ok) {
      return;
    }
    setLabel(l => ({ status: 'working', answer: l.answer, failure: null }));
    firstsFetch('/api/capeswap/labels/estimate', {
      listingId: listing.id.uuid,
      ...forParcel,
    }).then(answer => {
      if (answer?.ok && answer.estimate && Number.isInteger(answer.estimate.cents)) {
        setLabel({ status: 'idle', answer: answer.estimate, failure: null });
      } else {
        setLabel(l => ({ status: 'failed', answer: l.answer, failure: labelFailureOf(answer) }));
      }
    });
  };

  const suggest = () => {
    setState({ status: 'working' });
    changed();
    postJson('/api/ai/shipping-helper', { listingId: listing?.id?.uuid }).then(data => {
      if (data && data.ok) {
        setBox(data.box);
        setWeight(`${data.weightPounds}`);
        setState({ status: 'ai', why: data.why });
        // The seller asked for a price: the label price for the suggested box too
        if (labelMode && shipFromReady && !tooValuable) {
          getLabelPrice(parcelOf(data.box, own, `${data.weightPounds}`));
        }
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const use = () => {
    if (!Number.isInteger(cents)) {
      return;
    }
    const filled = onApply(cents, checked.ok ? checked.parcel : null);
    setUsed(filled ? 'withBox' : 'price');
    const weightPounds = Number(weight);
    const ownBox = box === CUSTOM && checked.ok ? checked.parcel : null;
    dispatch(
      rememberShipping(
        ownBox
          ? {
              box,
              weightPounds,
              lengthIn: ownBox.lengthIn,
              widthIn: ownBox.widthIn,
              heightIn: ownBox.heightIn,
            }
          : { box: box === CUSTOM ? tableBox || 'medium' : box, weightPounds }
      )
    ).catch(() => null);
  };

  const labelFailureLine =
    labelMode && label.status === 'failed' && !labelAnswer ? (
      <StatusLine error>
        <FormattedMessage
          id={`HeroDrop.shippingHelper.labelFailed.${label.failure}`}
          values={{ max: money(intl, labelsCore.INSURANCE_MAX_CENTS) }}
        />
      </StatusLine>
    ) : null;

  const needShipFromLine =
    labelMode && !shipFromReady ? (
      <p className={css.note}>
        <FormattedMessage
          id="HeroDrop.shippingHelper.needShipFrom"
          values={{
            link: chunks => <NamedLink name="ShipFromPage">{chunks}</NamedLink>,
          }}
        />
      </p>
    ) : null;

  const tooValuableLine =
    labelMode && shipFromReady && tooValuable ? (
      <p className={css.note}>
        <FormattedMessage
          id="HeroDrop.shippingHelper.labelFailed.too-valuable"
          values={{ max: money(intl, labelsCore.INSURANCE_MAX_CENTS) }}
        />
      </p>
    ) : null;

  const tablePrice = (
    <>
      <p className={css.estimate} aria-live="polite">
        {tableEstimate ? (
          <FormattedMessage
            id="HeroDrop.shippingHelper.estimate"
            values={{
              price: money(intl, tableEstimate.cents),
              b: chunks => <strong>{chunks}</strong>,
            }}
          />
        ) : box === CUSTOM ? (
          <FormattedMessage
            id={
              checked.ok
                ? 'HeroDrop.shippingHelper.ownBoxTooBig'
                : 'HeroDrop.shippingHelper.ownBoxNeeded'
            }
            values={{ maxSide: MAX_SIDE, max: shippingSettings.maxWeightPounds }}
          />
        ) : (
          <FormattedMessage
            id="HeroDrop.shippingHelper.noEstimate"
            values={{ max: shippingSettings.maxWeightPounds }}
          />
        )}
      </p>
      <p className={css.note}>
        <FormattedMessage id="HeroDrop.shippingHelper.estimateNote" />
      </p>
    </>
  );

  const labelPrice = labelAnswer ? (
    <>
      <p className={css.estimate} aria-live="polite">
        <FormattedMessage
          id="HeroDrop.shippingHelper.labelPrice"
          values={{
            price: money(intl, labelAnswer.cents),
            b: chunks => <strong>{chunks}</strong>,
          }}
        />
      </p>
      <p className={css.detail}>
        <FormattedMessage
          id={
            labelAnswer.days != null
              ? 'HeroDrop.shippingHelper.labelDetail'
              : 'HeroDrop.shippingHelper.labelDetailNoDays'
          }
          values={{
            service: `${CARRIER_NAMES[labelAnswer.carrier] || ''} ${labelAnswer.service ||
              ''}`.trim(),
            days: labelAnswer.days,
            place: intl.formatMessage({
              id: `HeroDrop.shippingHelper.place.${
                labelAnswer.place === 'maine' ? 'maine' : 'washington'
              }`,
            }),
          }}
        />
      </p>
      {labelAnswer.extras ? (
        <p className={css.detail}>
          <FormattedMessage
            id="HeroDrop.shippingHelper.labelExtras"
            values={{
              signature: money(intl, labelAnswer.extras.signatureCents || 0),
              insurance: money(intl, labelAnswer.extras.insuranceCents || 0),
              insured: money(intl, labelAnswer.extras.insuredCents || 0),
            }}
          />
        </p>
      ) : null}
      <p className={css.note}>
        <FormattedMessage id="HeroDrop.shippingHelper.labelNote" />
      </p>
    </>
  ) : (
    <>
      <Actions>
        <PillButton
          type="button"
          variant="secondary"
          onClick={() => getLabelPrice(parcel)}
          disabled={label.status === 'working' || !checked.ok}
        >
          <FormattedMessage
            id={
              label.status === 'working'
                ? 'HeroDrop.shippingHelper.gettingLabelPrice'
                : 'HeroDrop.shippingHelper.getLabelPrice'
            }
          />
        </PillButton>
      </Actions>
      <p className={css.note}>
        <FormattedMessage
          id={
            checked.ok
              ? 'HeroDrop.shippingHelper.labelPriceHint'
              : 'HeroDrop.shippingHelper.ownBoxNeeded'
          }
          values={{ maxSide: MAX_SIDE, max: shippingSettings.maxWeightPounds }}
        />
      </p>
    </>
  );

  return (
    <OneTapCard
      className={css.root}
      title={intl.formatMessage({ id: 'HeroDrop.shippingHelper.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.shippingHelper.intro' })}
    >
      <Actions>
        <PillButton
          type="button"
          onClick={suggest}
          disabled={state.status === 'working' || !listing?.id}
        >
          <FormattedMessage
            id={
              state.status === 'working'
                ? 'HeroDrop.shippingHelper.working'
                : 'HeroDrop.shippingHelper.button'
            }
          />
        </PillButton>
      </Actions>

      {state.status === 'error' ? (
        <StatusLine error>
          <FormattedMessage id={oneTapErrorId(state.error)} />{' '}
          <FormattedMessage id="HeroDrop.shippingHelper.pickYourself" />
        </StatusLine>
      ) : null}
      {state.status === 'remembered' ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.shippingHelper.remembered" />
        </StatusLine>
      ) : null}
      {state.status === 'ai' && state.why ? (
        <p className={styles.compareReason}>
          <AiLabel>
            <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
          </AiLabel>{' '}
          {state.why}
        </p>
      ) : null}

      <div className={css.inputs}>
        <div>
          <label className={styles.fieldLabel} htmlFor="capeswapShipBox">
            <FormattedMessage id="HeroDrop.shippingHelper.boxLabel" />
          </label>
          <select
            id="capeswapShipBox"
            className={css.select}
            value={box}
            onChange={e => {
              setBox(e.target.value);
              changed();
            }}
          >
            {shippingSettings.boxes.map(b => (
              <option key={b.id} value={b.id}>
                {`${b.label} (${b.inches} in)`}
              </option>
            ))}
            <option value={CUSTOM}>
              {intl.formatMessage({ id: 'HeroDrop.shippingHelper.ownBox' })}
            </option>
          </select>
        </div>
        <div>
          <label className={styles.fieldLabel} htmlFor="capeswapShipWeight">
            <FormattedMessage id="HeroDrop.shippingHelper.weightLabel" />
          </label>
          <input
            id="capeswapShipWeight"
            className={styles.textInput}
            type="number"
            inputMode="decimal"
            min="0.1"
            max={shippingSettings.maxWeightPounds}
            step="0.1"
            value={weight}
            onChange={e => {
              setWeight(e.target.value);
              changed();
            }}
          />
        </div>
      </div>

      {box === CUSTOM ? (
        <div className={css.sides}>
          {SIDES.map(k => (
            <div key={k}>
              <label className={styles.fieldLabel} htmlFor={`capeswapShipOwn-${k}`}>
                <FormattedMessage id={`HeroDrop.shippingHelper.${k}`} />
              </label>
              <input
                id={`capeswapShipOwn-${k}`}
                className={styles.textInput}
                type="number"
                inputMode="decimal"
                min="0.1"
                max={MAX_SIDE}
                step="0.1"
                value={own[k]}
                onChange={e => {
                  setOwn({ ...own, [k]: e.target.value });
                  changed();
                }}
              />
            </div>
          ))}
        </div>
      ) : null}

      {useTable ? tablePrice : labelPrice}
      {labelFailureLine}
      {needShipFromLine}
      {tooValuableLine}
      {overLimit ? (
        <div className={css.reminder} role="note">
          <FormattedMessage
            id="HeroDrop.shippingHelper.overLimit"
            values={{ limit: `$${shippingSettings.signatureAndInsuranceOverUSD}` }}
          />
        </div>
      ) : null}

      <Actions>
        {used ? (
          <span className={styles.done}>
            <FormattedMessage
              id={
                used === 'withBox'
                  ? 'HeroDrop.shippingHelper.usedWithBox'
                  : 'HeroDrop.shippingHelper.used'
              }
            />
          </span>
        ) : (
          <PillButton
            type="button"
            variant="secondary"
            onClick={use}
            disabled={!Number.isInteger(cents)}
          >
            <FormattedMessage id="HeroDrop.shippingHelper.use" />
          </PillButton>
        )}
      </Actions>
    </OneTapCard>
  );
};

export default ShippingHelper;
