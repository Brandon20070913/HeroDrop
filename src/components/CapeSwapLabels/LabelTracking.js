import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../util/capeswapLabels';
import { CARRIERS } from '../../util/capeswapTracking';
import { trackingOf } from '../../util/capeswapPayoutAfterDeliveryCore';
import labelsCore from '../../util/capeswapLabelsCore';

import { SecondaryButton } from '../Button/Button';

import css from './LabelCard.module.css';

const FAILURES = ['busy', 'no-answer', 'setup', 'login'];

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
  return FAILURES.includes(answer?.reason) ? answer.reason : 'no-answer';
};

const dateText = (intl, iso) =>
  iso
    ? intl.formatDate(new Date(iso), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

/**
 * CapeSwap labels, Build 5: the latest tracking status of a CapeSwap label, on the order page,
 * for the buyer (once the order is marked shipped) and the seller. "Check for an update" asks
 * for it on a click; the label company's updates also arrive on their own.
 *
 * A tracking status here never changes the order: no order step and no payout starts from it.
 * Not shown when the order was marked shipped with a different tracking number.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transactionId the order's id (UUID)
 * @param {Object?} props.metadata the order's metadata
 * @param {boolean} props.isProvider the seller is looking
 * @param {boolean} props.waitsToShip the order is paid and not marked shipped yet
 * @returns {JSX.Element|null}
 */
const LabelTracking = props => {
  const { transactionId, metadata, isProvider, waitsToShip } = props;
  const intl = useIntl();
  const labelsOn = useCapeSwapLabels();
  // A cancelled label isn't mailed, so it has no tracking to show
  const label = labelsCore.usableLabelOf(metadata);
  const [tracking, setTracking] = useState(() => labelsCore.labelTrackingOf(metadata));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const shipped = trackingOf(metadata);
  const shippedWithAnother = !!shipped && !!label && shipped.number !== label.trackingNumber;
  if (!labelsOn || !label || !transactionId || shippedWithAnother) {
    return null;
  }
  if (!isProvider && waitsToShip) {
    return null;
  }

  const txUuid = transactionId.uuid || transactionId;
  const carrier = CARRIERS[label.carrier];

  const check = () => {
    setBusy(true);
    setFailure(null);
    firstsFetch('/api/capeswap/labels/tracking', { transactionId: txUuid }).then(answer => {
      setBusy(false);
      if (!answer.ok) {
        setFailure(failureOf(answer));
        return;
      }
      setTracking(labelsCore.labelTrackingOf({ [labelsCore.TRACKING_KEY]: answer.tracking }));
    });
  };

  return (
    <section className={css.root} aria-labelledby="capeswap-label-tracking-title">
      <h2 id="capeswap-label-tracking-title" className={css.title}>
        <FormattedMessage id="HeroDrop.labels.tracking.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage
          id="HeroDrop.labels.tracking.number"
          values={{
            carrier: carrier ? carrier.name : label.carrier.toUpperCase(),
            number: carrier ? (
              <a
                className={css.inlineLink}
                href={carrier.url(label.trackingNumber)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label.trackingNumber}
              </a>
            ) : (
              label.trackingNumber
            ),
          }}
        />
      </p>
      <p className={css.text} aria-live="polite">
        {tracking ? (
          <>
            <strong className={css.number}>
              <FormattedMessage id={`HeroDrop.labels.tracking.status.${tracking.status}`} />
            </strong>
            {tracking.status === 'DELIVERED' && tracking.deliveredAt ? (
              <>
                {' '}
                <FormattedMessage
                  id="HeroDrop.labels.tracking.deliveredOn"
                  values={{ date: dateText(intl, tracking.deliveredAt) }}
                />
              </>
            ) : tracking.statusDate ? (
              <>
                {' '}
                <FormattedMessage
                  id="HeroDrop.labels.tracking.updated"
                  values={{ date: dateText(intl, tracking.statusDate) }}
                />
              </>
            ) : null}
          </>
        ) : (
          <FormattedMessage id="HeroDrop.labels.tracking.none" />
        )}
      </p>
      {tracking?.testNumber ? (
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.labels.tracking.test" />
        </p>
      ) : null}
      <div className={css.buttons}>
        <SecondaryButton
          className={css.button}
          type="button"
          onClick={check}
          inProgress={busy}
          disabled={busy}
        >
          <FormattedMessage id="HeroDrop.labels.tracking.check" />
        </SecondaryButton>
      </div>
      {failure ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.labels.tracking.failed.${failure}`} />
        </p>
      ) : null}
    </section>
  );
};

export default LabelTracking;
