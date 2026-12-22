import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { weightText } from '../../util/capeswapAntiScamCore';
import { STATES } from '../../util/capeswapClaimsCore';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';
import sealedCss from '../CapeSwapSealed/CapeSwapSealed.module.css';
import css from './OrderProtectionParts.module.css';

/**
 * CapeSwap protection suite: the parts the order page and the admin pages share. The words are
 * CapeSwapProtection.order.* in en.json (drafts: DRAFT — CHECK WITH LAWYER).
 */

/**
 * A loud note, for something a person must look at before they decide.
 */
export const Warning = ({ titleId, children }) => (
  <div className={css.warning} role="alert">
    <span className={css.warningTitle}>
      <FormattedMessage id={titleId} />
    </span>
    {children}
  </div>
);

/**
 * The buyer's bank is deciding (or decided): the order is frozen.
 *
 * @param {Object} props
 * @param {string?} props.stage 'answer', 'waiting', 'lost' or 'won' from chargebackStage
 * @param {boolean} props.isSeller
 */
export const BankDisputeNote = ({ stage, isSeller }) => {
  if (!stage || stage === 'won') {
    return null;
  }
  const step = stage === 'lost' ? 'lost' : 'open';
  return (
    <section className={firstsCss.weatherPanel}>
      <h3 className={sealedCss.title}>
        <FormattedMessage id={`CapeSwapProtection.order.dispute.${step}.title`} />
      </h3>
      <p className={firstsCss.headsUpLine}>
        <FormattedMessage
          id={`CapeSwapProtection.order.dispute.${step}.${isSeller ? 'seller' : 'buyer'}`}
        />
      </p>
    </section>
  );
};

const StampPhoto = ({ url, labelId }) => {
  const intl = useIntl();
  const label = intl.formatMessage({ id: labelId });
  return (
    <li className={sealedCss.slot}>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <img className={sealedCss.slotImage} src={url} alt={label} />
        </a>
      ) : (
        <span className={sealedCss.slotEmpty}>
          <FormattedMessage id="CapeSwapSealed.box.noLink" />
        </span>
      )}
      <p className={sealedCss.slotName}>{label}</p>
    </li>
  );
};

/**
 * The two photos of the factory stamp side by side, and what the comparison said. For the
 * seller's return check and for admins; the buyer never gets this view.
 *
 * @param {Object?} props.stamp evidence.returnStamp (seller and admin view)
 */
export const StampCompare = ({ stamp }) => {
  if (!stamp?.saved || !stamp.result) {
    return null;
  }
  const codes =
    stamp.beforeCode && stamp.afterCode ? (
      <p className={firstsCss.checkoutHint}>
        <FormattedMessage
          id="CapeSwapProtection.order.stamp.codes"
          values={{ before: stamp.beforeCode, after: stamp.afterCode }}
        />
      </p>
    ) : null;
  return (
    <div className={css.compare}>
      {stamp.mismatch ? (
        <Warning titleId="CapeSwapProtection.order.stamp.mismatch.title">
          <FormattedMessage id="CapeSwapProtection.order.stamp.mismatch.body" />
        </Warning>
      ) : (
        <p className={firstsCss.headsUpLine}>
          <FormattedMessage
            id={`CapeSwapProtection.order.stamp.${stamp.result === 'match' ? 'match' : 'unsure'}`}
          />
        </p>
      )}
      <ul className={sealedCss.slots}>
        <StampPhoto url={stamp.beforeUrl} labelId="CapeSwapProtection.order.stamp.before" />
        <StampPhoto url={stamp.url} labelId="CapeSwapProtection.order.stamp.after" />
      </ul>
      {codes}
    </div>
  );
};

/**
 * The buyer photographs the factory stamp before a return label is made.
 *
 * @param {Object} props
 * @param {Object?} props.stamp evidence.returnStamp (buyer view)
 * @param {React.ReactNode} props.button the file button
 * @param {React.ReactNode} props.error
 */
export const ReturnStampCard = ({ stamp, button, error }) => {
  if (!stamp || (!stamp.open && !stamp.saved)) {
    return null;
  }
  return (
    <section className={firstsCss.weatherPanel}>
      <h3 className={sealedCss.title}>
        <FormattedMessage id="CapeSwapProtection.order.stamp.buyer.title" />
      </h3>
      {stamp.saved ? (
        <p className={sealedCss.success} role="status">
          <FormattedMessage id="CapeSwapProtection.order.stamp.buyer.saved" />
        </p>
      ) : (
        <>
          <p className={firstsCss.headsUpLine}>
            <FormattedMessage id="CapeSwapProtection.order.stamp.buyer.body" />
          </p>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapProtection.order.stamp.where" />
          </p>
          <div className={firstsCss.requestButtons}>{button}</div>
          {error}
        </>
      )}
    </section>
  );
};

/**
 * The weight going out against the weight coming back, when they are too far apart, and what
 * that stops. Once the return is marked "arrived" its timer can't be stopped any more, so the
 * text says to check the item, not that the refund waits.
 *
 * @param {Object?} props.audit evidence.weightAudit (seller and admin view)
 * @param {string?} props.state the return's state
 */
export const WeightAuditWarning = ({ audit, state }) => {
  if (!audit?.flag) {
    return null;
  }
  const next = audit.clearedAt
    ? 'cleared'
    : state === STATES.RETURN_DELIVERED
    ? 'arrived'
    : state === STATES.RETURN_REVIEW
    ? 'review'
    : 'held';
  return (
    <Warning titleId="CapeSwapProtection.order.weight.title">
      <span className={css.weights}>
        <span>
          <FormattedMessage id="CapeSwapProtection.order.weight.out" />{' '}
          <strong>{weightText(audit.outboundOz)}</strong>
        </span>
        <span>
          <FormattedMessage id="CapeSwapProtection.order.weight.back" />{' '}
          <strong>{weightText(audit.returnOz)}</strong>
        </span>
      </span>
      <FormattedMessage
        id="CapeSwapProtection.order.weight.body"
        values={{ diff: weightText(Math.abs(audit.diffOz)), percent: audit.diffPercent }}
      />{' '}
      <FormattedMessage id={`CapeSwapProtection.order.weight.next.${next}`} />
    </Warning>
  );
};
