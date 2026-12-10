import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import GrandOpeningTermsLink from '../../components/GrandOpeningTermsLink/GrandOpeningTermsLink';

import css from './PromoCodeBox.module.css';

// The reasons the server gives for refusing a code. Each has its own message.
// goldBetter: a Gold member's savings are bigger than the code's on this order, so Gold is used
const KNOWN_REASONS = [
  'invalid',
  'expired',
  'used',
  'pending',
  'login',
  'notApplicable',
  'goldBetter',
  // CapeSwap deals (22 features, Batch 3): a seller's or a creator's code
  'ended',
  'usedUp',
  'dealBetter',
  'minOrder',
  'ownCode',
];

/**
 * HeroDrop: the "Promo code" box on the checkout page.
 *
 * It only shows things and passes on what the buyer typed. Whether a code is accepted is
 * decided by the server (see CheckoutPageWithPayment.js and server/api-util/heroDropPromo.js).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {string?} props.appliedCode the code that is taken off the total right now
 * @param {string?} props.saving the discount as text, for example "$15.00"
 * @param {boolean?} props.checking true while the server is being asked
 * @param {string?} props.errorReason why the last code was refused ('invalid', 'expired', 'used', ...)
 * @param {boolean?} props.notCharged true when a code was refused while paying: adds "You have not been charged"
 * @param {string?} props.suggestedCode a code to fill in for the buyer (they copied it earlier)
 * @param {string?} props.endDate the offer's last day as text, for the "expired" message
 * @param {string?} props.minOrder the smallest order a creator code works on, as text
 * @param {boolean?} props.locked true when the order is already placed: the code cannot be taken off any more
 * @param {Function} props.onApply called with the typed code
 * @param {Function} props.onRemove called when the buyer takes the code off
 * @returns {JSX.Element}
 */
const PromoCodeBox = props => {
  const {
    className,
    appliedCode,
    saving,
    checking,
    errorReason,
    notCharged,
    suggestedCode,
    endDate,
    minOrder,
    locked,
    onApply,
    onRemove,
  } = props;
  const intl = useIntl();
  const [typed, setTyped] = useState('');

  // Fill in a code the buyer picked up earlier, unless they already typed something.
  useEffect(() => {
    if (suggestedCode) {
      setTyped(current => current || suggestedCode);
    }
  }, [suggestedCode]);

  const classes = classNames(css.root, className);
  const label = intl.formatMessage({ id: 'HeroDrop.promo.box.label' });

  if (appliedCode && saving) {
    return (
      <div className={classes}>
        <p className={css.label}>{label}</p>
        <div className={css.applied}>
          <p className={css.appliedText} role="status">
            <span className={css.check} aria-hidden="true">
              ✓
            </span>
            <FormattedMessage
              id="HeroDrop.promo.box.applied"
              values={{ code: <strong className={css.code}>{appliedCode}</strong>, amount: saving }}
            />
          </p>
          {locked ? null : (
            <button type="button" className={css.remove} onClick={onRemove}>
              <FormattedMessage id="HeroDrop.promo.box.remove" />
            </button>
          )}
        </div>
        <p className={css.terms}>
          <GrandOpeningTermsLink />
        </p>
      </div>
    );
  }

  const reason = KNOWN_REASONS.includes(errorReason) ? errorReason : errorReason ? 'unknown' : null;
  const hasCode = typed.trim() !== '';

  const handleSubmit = e => {
    e.preventDefault();
    if (hasCode && !checking) {
      onApply(typed);
    }
  };

  return (
    <form className={classes} onSubmit={handleSubmit} noValidate>
      <label className={css.label} htmlFor="heroDropPromoCode">
        {label}
      </label>
      <div className={css.row}>
        <input
          id="heroDropPromoCode"
          className={css.input}
          type="text"
          name="promoCode"
          value={typed}
          onChange={e => setTyped(e.target.value)}
          maxLength={64}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          readOnly={checking}
          aria-invalid={reason ? 'true' : undefined}
          aria-describedby="heroDropPromoCodeMessage"
        />
        <button type="submit" className={css.apply} disabled={!hasCode || checking}>
          <FormattedMessage
            id={checking ? 'HeroDrop.promo.box.checking' : 'HeroDrop.promo.box.apply'}
          />
        </button>
      </div>
      <p id="heroDropPromoCodeMessage" className={css.message} role="status">
        {reason ? (
          <>
            <FormattedMessage
              id={`HeroDrop.promo.box.error.${reason}`}
              values={{ endDate, minOrder }}
            />
            {notCharged ? (
              <>
                {' '}
                <FormattedMessage id="HeroDrop.promo.box.notCharged" />
              </>
            ) : null}
          </>
        ) : null}
      </p>
      <p className={css.terms}>
        <GrandOpeningTermsLink />
      </p>
    </form>
  );
};

export default PromoCodeBox;
