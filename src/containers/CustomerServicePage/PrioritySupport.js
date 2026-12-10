import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { isLegend } from '../../util/capeswapRanks';

import css from './CustomerServicePage.module.css';

/**
 * The email subject for a Legend's priority email: "[Priority] Help request". The start comes
 * from configCapeSwapTrust.js (ranks.prioritySupportSubject), so a mail filter can sort it.
 */
export const prioritySubjectOf = intl =>
  `${configCapeSwapTrust.ranks?.prioritySupportSubject || '[Priority]'} ${intl.formatMessage({
    id: 'HeroDrop.prioritySupport.subject',
  })}`;

/**
 * CapeSwap trust rebuild (6-3): the Legend perk "Priority support". Only a signed-in Legend
 * sees it: an email button that marks the email as priority in its subject. It waits until
 * the page is open in the browser, because the server draws every page signed out.
 *
 * @param {Object} props
 * @param {string} props.email the support address
 */
const PrioritySupport = props => {
  const { email } = props;
  const intl = useIntl();
  const currentUser = useSelector(state => state.user?.currentUser);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !email || !isLegend(currentUser)) {
    return null;
  }
  const href = `mailto:${email}?subject=${encodeURIComponent(prioritySubjectOf(intl))}`;
  return (
    <section className={css.priority} aria-labelledby="help-priority-title">
      <span className={css.priorityTag}>
        <FormattedMessage id="HeroDrop.rank.legend" />
      </span>
      <h2 id="help-priority-title" className={css.cardTitle}>
        <FormattedMessage id="HeroDrop.prioritySupport.title" />
      </h2>
      <p className={css.cardText}>
        <FormattedMessage id="HeroDrop.prioritySupport.text" />
      </p>
      <a className={css.priorityButton} href={href}>
        <FormattedMessage id="HeroDrop.prioritySupport.button" />
      </a>
    </section>
  );
};

export default PrioritySupport;
