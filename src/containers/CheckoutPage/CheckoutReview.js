/**
 * CapeSwap faster checkout (Build 1, CHECKOUT_FAST): the short review screen.
 *
 * A returning buyer with a saved card and a saved address sees where the order ships and which
 * card pays for it, each with a "Change" button, in place of the address form and the card
 * form. The item and the total are shown by the order summary, and the Pay button says the
 * total ("Pay $65.00").
 *
 * It only shows what the payment form already holds. Pressing "Change" opens that part of the
 * form again.
 */
import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { addressLines } from '../../util/capeswapAddressBookCore';

import { Heading } from '../../components';

import css from './CheckoutPage.module.css';

// Stripe's names for the card brands -> the names people know
const BRANDS = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
};

/**
 * Is a saved card past its expiry month?
 *
 * @param {Object?} card { expirationMonth (1 to 12), expirationYear }
 * @param {Date?} now
 * @returns {boolean} true also when the dates can't be read
 */
export const isSavedCardExpired = (card, now = new Date()) => {
  const month = Number(card?.expirationMonth);
  const year = Number(card?.expirationYear);
  if (!Number.isInteger(month) || !Number.isInteger(year)) {
    return true;
  }
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;
  return year < thisYear || (year === thisYear && month < thisMonth);
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.address the saved address the order ships to
 * @param {Object} props.card the saved card: { brand, last4Digits, expirationMonth, expirationYear }
 * @param {Function} props.onChangeAddress
 * @param {Function} props.onChangeCard
 * @param {boolean?} props.disabled true while the payment is being sent
 * @returns {JSX.Element}
 */
const CheckoutReview = props => {
  const { address, card, onChangeAddress, onChangeCard, disabled } = props;
  const intl = useIntl();

  const brand =
    BRANDS[(card?.brand)] || intl.formatMessage({ id: 'HeroDrop.checkoutFast.review.card' });
  const month = `${card?.expirationMonth || ''}`.padStart(2, '0');
  const year = `${card?.expirationYear || ''}`.slice(-2);

  return (
    <section className={css.fastReview} aria-labelledby="capeswap-checkout-review">
      <Heading as="h3" rootClassName={css.fastReviewTitle} id="capeswap-checkout-review">
        <FormattedMessage id="HeroDrop.checkoutFast.review.title" />
      </Heading>
      <p className={css.fastReviewLead}>
        <FormattedMessage id="HeroDrop.checkoutFast.review.lead" />
      </p>

      <div className={css.fastReviewRow}>
        <div className={css.fastReviewPart}>
          <h4 className={css.fastReviewLabel}>
            <FormattedMessage id="HeroDrop.checkoutFast.review.shipTo" />
          </h4>
          <p className={css.fastReviewText}>
            <span className={css.fastReviewStrong}>{address.name}</span>
            {addressLines(address).map(line => (
              <span key={line}>{line}</span>
            ))}
          </p>
        </div>
        <button
          type="button"
          className={css.fastReviewChange}
          onClick={onChangeAddress}
          disabled={disabled}
          aria-label={intl.formatMessage({ id: 'HeroDrop.checkoutFast.review.changeAddress' })}
        >
          <FormattedMessage id="HeroDrop.checkoutFast.review.change" />
        </button>
      </div>

      <div className={css.fastReviewRow}>
        <div className={css.fastReviewPart}>
          <h4 className={css.fastReviewLabel}>
            <FormattedMessage id="HeroDrop.checkoutFast.review.payWith" />
          </h4>
          <p className={css.fastReviewText}>
            <span className={css.fastReviewStrong}>
              <FormattedMessage
                id="HeroDrop.checkoutFast.review.cardLine"
                values={{ brand, last4: card?.last4Digits }}
              />
            </span>
            <span>
              <FormattedMessage
                id="HeroDrop.checkoutFast.review.cardExpires"
                values={{ month, year }}
              />
            </span>
          </p>
        </div>
        <button
          type="button"
          className={css.fastReviewChange}
          onClick={onChangeCard}
          disabled={disabled}
          aria-label={intl.formatMessage({ id: 'HeroDrop.checkoutFast.review.changeCard' })}
        >
          <FormattedMessage id="HeroDrop.checkoutFast.review.change" />
        </button>
      </div>
    </section>
  );
};

export default CheckoutReview;
