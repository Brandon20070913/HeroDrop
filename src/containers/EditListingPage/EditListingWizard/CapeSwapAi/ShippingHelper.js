import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { formatMoney } from '../../../../util/currency';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import {
  shippingSettings,
  shippingEstimate,
  needsSignature,
  rememberedShipping,
  rememberShipping,
} from '../../../../util/capeswapShipping';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './ShippingHelper.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap feature 10, Shipping price helper: the AI suggests the box and weight for the item,
 * the rate table (config/configCapeSwapShipping.js) turns them into an estimate, and the seller
 * can change both. Over $500 it reminds the seller about signature confirmation and insurance.
 * Nothing changes until Use this price. The box and weight are remembered for the next listing.
 * Without the AI, the seller picks the box and weight and still gets the estimate.
 *
 * @param {Object} props
 * @param {Object} props.listing the listing being edited
 * @param {Function} props.onApply (cents) => void
 */
const ShippingHelper = ({ listing, onApply }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const currentUser = useSelector(state => state.user?.currentUser);
  const remembered = rememberedShipping(currentUser);
  const price = listing?.attributes?.price || null;

  const [box, setBox] = useState(remembered?.box || 'medium');
  const [weight, setWeight] = useState(remembered ? `${remembered.weightPounds}` : '1');
  const [state, setState] = useState({ status: remembered ? 'remembered' : 'idle' });
  const [used, setUsed] = useState(false);

  const estimate = shippingEstimate({ box, weightPounds: Number(weight), price });
  const overLimit = needsSignature(price);

  const suggest = () => {
    setState({ status: 'working' });
    setUsed(false);
    postJson('/api/ai/shipping-helper', { listingId: listing?.id?.uuid }).then(data => {
      if (data && data.ok) {
        setBox(data.box);
        setWeight(`${data.weightPounds}`);
        setState({ status: 'ai', why: data.why });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  const use = () => {
    if (!estimate) {
      return;
    }
    onApply(estimate.cents);
    setUsed(true);
    dispatch(rememberShipping({ box, weightPounds: Number(weight) })).catch(() => null);
  };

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
              setUsed(false);
            }}
          >
            {shippingSettings.boxes.map(b => (
              <option key={b.id} value={b.id}>
                {`${b.label} (${b.inches} in)`}
              </option>
            ))}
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
              setUsed(false);
            }}
          />
        </div>
      </div>

      <p className={css.estimate} aria-live="polite">
        {estimate ? (
          <FormattedMessage
            id="HeroDrop.shippingHelper.estimate"
            values={{
              price: formatMoney(intl, new Money(estimate.cents, 'USD')),
              b: chunks => <strong>{chunks}</strong>,
            }}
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
            <FormattedMessage id="HeroDrop.shippingHelper.used" />
          </span>
        ) : (
          <PillButton type="button" variant="secondary" onClick={use} disabled={!estimate}>
            <FormattedMessage id="HeroDrop.shippingHelper.use" />
          </PillButton>
        )}
      </Actions>
    </OneTapCard>
  );
};

export default ShippingHelper;
