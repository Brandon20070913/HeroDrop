import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useAiFeatures } from '../../util/capeswapAi';
import { needsSignature } from '../../util/capeswapShipping';
import { packingKind } from '../../util/capeswapPackingCore';
import { CARRIERS, carrierOf } from '../../util/capeswapTracking';
import shippingSettings from '../../config/configCapeSwapShipping';

import ExternalLink from '../ExternalLink/ExternalLink';
import { PrimaryButton } from '../Button/Button';

import css from './ShipHelp.module.css';

// The carriers whose tracking numbers the box takes (the label pages' carriers)
const TRACKED_CARRIERS = ['usps', 'ups', 'fedex'];

/**
 * The tracking number typed or pasted, with its carrier, or null when it isn't a USPS, UPS or
 * FedEx number. Spaces and dashes are taken out.
 *
 * @param {string} text
 * @returns {{ number: string, carrier: string }|null}
 */
export const trackingFromInput = text => {
  const number = `${text || ''}`.replace(/[\s-]/g, '').toUpperCase();
  const carrier = carrierOf(number);
  return carrier && TRACKED_CARRIERS.includes(carrier) ? { number, carrier } : null;
};

/**
 * CapeSwap Shipping help (fix #31): on the seller's order page while the order waits to ship,
 * the carriers' label pages, a packing tip for the item type, and one box for the tracking
 * number. The number goes to the buyer as an order chat message (the order chat shows it as a
 * tracking link). Nothing about the order itself changes.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the item sold
 * @param {Function?} props.onSendTracking text => Promise; null when the chat is closed
 * @param {boolean?} props.sendInProgress
 * @param {string?} props.className
 * @param {Object?} props.filledTracking CapeSwap labels: a bought label ({ trackingNumber }),
 *   whose number starts in the box. The seller still sends it. Null once the label is
 *   cancelled, which empties the box again.
 * @returns {JSX.Element}
 */
const ShipHelp = props => {
  const {
    listing,
    onSendTracking,
    sendInProgress = false,
    className,
    filledTracking = null,
  } = props;
  const intl = useIntl();
  const aiFeatures = useAiFeatures();
  const filledNumber = filledTracking?.trackingNumber || '';
  const [value, setValue] = useState(filledNumber);
  // The label number the box was last filled with
  const filledBefore = useRef(filledNumber);
  // CapeSwap labels: a label bought while the page is open fills the empty box, and a label
  // cancelled while it is open takes its number back out (unless the seller changed the box)
  useEffect(() => {
    const before = filledBefore.current;
    filledBefore.current = filledNumber;
    if (filledNumber) {
      setValue(current => current || filledNumber);
    } else if (before) {
      setValue(current => (current === before ? '' : current));
    }
  }, [filledNumber]);
  const [status, setStatus] = useState(null); // null, 'invalid', 'sent' or 'failed'

  const { title = '', publicData = {}, price } = listing?.attributes || {};
  const kind = packingKind(publicData, title);
  // With the AI packing guide on, its "Ready to ship?" card below has the full steps
  const showTip = !aiFeatures.packingGuide;

  const handleSubmit = e => {
    e.preventDefault();
    const tracking = trackingFromInput(value);
    if (!tracking) {
      setStatus('invalid');
      return;
    }
    const message = intl.formatMessage(
      { id: 'HeroDrop.shipHelp.trackingMessage' },
      { carrier: CARRIERS[tracking.carrier].name, number: tracking.number }
    );
    setStatus(null);
    Promise.resolve(onSendTracking(message))
      .then(resp => {
        const sent = !!resp?.payload?.uuid;
        setStatus(sent ? 'sent' : 'failed');
        if (sent) {
          setValue('');
        }
      })
      .catch(() => setStatus('failed'));
  };

  const inputId = 'ship-help-tracking';
  const hintId = 'ship-help-tracking-hint';
  const statusId = 'ship-help-tracking-status';

  return (
    <section className={classNames(css.root, className)} aria-labelledby="ship-help-title">
      <h2 id="ship-help-title" className={css.title}>
        <FormattedMessage id="HeroDrop.shipHelp.title" />
      </h2>

      <p className={css.text}>
        <FormattedMessage id="HeroDrop.shipHelp.labelIntro" />
      </p>
      <ul className={css.carriers}>
        {shippingSettings.labelPages.map(page => (
          <li key={page.id}>
            <ExternalLink
              className={css.carrierLink}
              href={page.url}
              aria-label={intl.formatMessage(
                { id: 'HeroDrop.shipHelp.labelPageNewTab' },
                { carrier: page.name }
              )}
            >
              <FormattedMessage id="HeroDrop.shipHelp.labelPage" values={{ carrier: page.name }} />
            </ExternalLink>
          </li>
        ))}
      </ul>

      {showTip ? (
        <div className={css.tip}>
          <h3 className={css.subTitle}>
            <FormattedMessage id="HeroDrop.shipHelp.tipTitle" />
          </h3>
          <p className={css.text}>
            <FormattedMessage id={`HeroDrop.packing.step.${kind}`} />
          </p>
          {needsSignature(price) ? (
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.packing.step.signature" />
            </p>
          ) : null}
        </div>
      ) : null}

      {onSendTracking ? (
        <form className={css.form} onSubmit={handleSubmit} noValidate>
          <label className={css.subTitle} htmlFor={inputId}>
            <FormattedMessage id="HeroDrop.shipHelp.trackingLabel" />
          </label>
          <p id={hintId} className={css.hint}>
            <FormattedMessage id="HeroDrop.shipHelp.trackingHint" />
          </p>
          <div className={css.row}>
            <input
              id={inputId}
              className={css.input}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              value={value}
              onChange={e => {
                setValue(e.target.value);
                setStatus(null);
              }}
              aria-describedby={`${hintId} ${statusId}`}
              aria-invalid={status === 'invalid' || undefined}
            />
            <PrimaryButton
              className={css.send}
              type="submit"
              inProgress={sendInProgress}
              disabled={!value.trim() || sendInProgress}
            >
              <FormattedMessage id="HeroDrop.shipHelp.trackingSend" />
            </PrimaryButton>
          </div>
          <p
            id={statusId}
            className={status === 'sent' ? css.sent : css.error}
            role="status"
            aria-live="polite"
          >
            {status ? <FormattedMessage id={`HeroDrop.shipHelp.tracking.${status}`} /> : null}
          </p>
        </form>
      ) : null}
    </section>
  );
};

export default ShipHelp;
