import React, { useState } from 'react';
import classNames from 'classnames';

import guarantee from '../../../config/configCapeSwapGuarantee';
import { FormattedMessage } from '../../../util/reactIntl';
import { POLICY_RETURNS, getPolicyLinkProps } from '../../../util/heroDropPolicy';
import { NamedLink } from '../../../components';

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
 * It opens a small panel with the 3 steps of a claim. The numbers come from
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
  const rulesLink = getPolicyLinkProps(POLICY_RETURNS);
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
      <div id="capeswap-guarantee-steps" className={css.panel} hidden={!open}>
        <ol className={css.steps}>
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.step1" values={values} />
          </li>
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.step2" values={values} />
          </li>
          <li className={css.step}>
            <FormattedMessage id="HeroDrop.guaranteeBadge.step3" values={values} />
          </li>
        </ol>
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
