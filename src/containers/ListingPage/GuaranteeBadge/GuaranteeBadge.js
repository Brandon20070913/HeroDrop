import React, { useState } from 'react';
import classNames from 'classnames';

import guarantee from '../../../config/configCapeSwapGuarantee';
import { orderCompletesSentence } from '../../../config/configOrderCompletes';
import { FormattedMessage } from '../../../util/reactIntl';
import { useLaunchBasic } from '../../../util/capeswapLaunchBasics';
import { POLICY_RETURNS, getPolicyLinkProps } from '../../../util/heroDropPolicy';
import { NamedLink, PolicyPageLink } from '../../../components';
import { GuaranteeProofLine } from '../../../components/CapeSwapSealed/SealedListingNote';
import { useSelector } from 'react-redux';
import { sealedSettingsOf } from '../../../ducks/capeswapSealed.duck';

import css from './GuaranteeBadge.module.css';

const ShieldIcon = () => (
  <svg
    className={css.icon}
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
    <polyline points="8.5,12 11,14.5 15.5,9.5" />
  </svg>
);

/**
 * CapeSwap (fix #23 of the "50 fixes" job): the "CapeSwap Guarantee" badge by the Buy button.
 * It opens a small panel with the 3 steps of a claim, then when the order is complete
 * (config/configOrderCompletes.js, the same sentence as the help pages). The numbers come from
 * config/configCapeSwapGuarantee.js, like the Help page and the Ask CapeSwap assistant, so
 * they stay matched with the Returns and refunds page.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @returns {JSX.Element} the badge and its panel
 */
const GuaranteeBadge = props => {
  const { className } = props;
  const [open, setOpen] = useState(false);
  // When the order is complete, in the same sentence as the help pages (launch basics Build 5
  // counts it from delivery while it is on)
  const afterDelivery = useLaunchBasic('payoutAfterDelivery');
  const rulesLink = getPolicyLinkProps(POLICY_RETURNS);
  // Sealed item protection (Fix 3): the refund comes once the return is checked
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  const values = {
    reportDays: guarantee.reportDays,
    sellerDays: guarantee.sellerAnswerDays,
    decideDays: guarantee.decideDays,
  };

  return (
    <div className={classNames(css.root, className)}>
      <button
        type="button"
        className={css.badge}
        aria-expanded={open}
        aria-controls="capeswap-guarantee-steps"
        onClick={() => setOpen(!open)}
      >
        <ShieldIcon />
        <FormattedMessage id="HeroDrop.guaranteeBadge.button" />
        <svg
          className={classNames(css.chevron, { [css.chevronOpen]: open })}
          width="12"
          height="12"
          viewBox="0 0 14 14"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3 5l4 4 4-4" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {sealedSettings.guaranteePromise ? (
        /* Rival Radar, finding 11: the promise first, then the same page the home card's "What a
           claim needs" opens. On only with GUARANTEE_PROMISE_LINE (staging, until the lawyer
           has approved the words). */
        <p className={css.promise}>
          <FormattedMessage
            id="HeroDrop.guaranteeBadge.promise"
            values={{
              link: (
                <PolicyPageLink page="returns" className={css.promiseLink}>
                  <FormattedMessage id="HeroDrop.guaranteeBadge.promiseLink" />
                </PolicyPageLink>
              ),
            }}
          />
        </p>
      ) : (
        /* CapeSwap sealed item protection (Fix 6): claims need proof */
        <GuaranteeProofLine />
      )}
      <div id="capeswap-guarantee-steps" className={css.panel} hidden={!open}>
        <ol className={css.steps}>
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.step1" values={values} />
          </li>
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.step2" values={values} />
          </li>
          <li className={css.step}>
            <FormattedMessage
              id={
                sealedOn ? 'CapeSwapSealed.guaranteeBadge.step3' : 'HeroDrop.guaranteeBadge.step3'
              }
              values={values}
            />
          </li>
        </ol>
        <p className={css.completes}>{orderCompletesSentence(afterDelivery)}</p>
        {rulesLink ? (
          <NamedLink {...rulesLink} className={css.rulesLink}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.rules" />
          </NamedLink>
        ) : null}
      </div>
    </div>
  );
};

export default GuaranteeBadge;
