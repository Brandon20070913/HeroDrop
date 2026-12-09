import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import NamedLink from '../NamedLink/NamedLink';

import css from './GrandOpeningTermsLink.module.css';

/**
 * CapeSwap: the small "Terms" link that goes with every mention of the grand opening offer.
 * It opens /grand-opening-terms (GrandOpeningTermsPage). Screen readers hear its full name,
 * "Grand opening offer terms".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules
 * @param {boolean?} props.onDark white letters, for a dark or red background
 * @returns {JSX.Element}
 */
const GrandOpeningTermsLink = props => {
  const { className, onDark = false } = props;
  const intl = useIntl();
  return (
    <NamedLink
      name="GrandOpeningTermsPage"
      className={classNames(css.root, { [css.onDark]: onDark }, className)}
      ariaLabel={intl.formatMessage({ id: 'HeroDrop.promo.termsLinkLabel' })}
    >
      <FormattedMessage id="HeroDrop.promo.termsLink" />
    </NamedLink>
  );
};

export default GrandOpeningTermsLink;
