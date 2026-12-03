import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';

import NamedLink from '../NamedLink/NamedLink';
import StickerTag from '../StickerTag/StickerTag';

import css from './AnnouncementBar.module.css';

/**
 * HeroDrop announcement bar: the yellow promo bar above the header.
 * It has three parts: a small comic label, one sentence, and a link to the promo details
 * on the home page.
 *
 * This component only draws the bar. Whether it shows is decided by the Page component,
 * which asks isGrandOpeningPromoOn() in util/heroDropPromo.js.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @returns {JSX.Element} the announcement bar
 */
const AnnouncementBar = props => {
  const { className, rootClassName } = props;
  const intl = useIntl();
  const classes = classNames(rootClassName || css.root, className);
  const label = intl.formatMessage({ id: 'HeroDrop.announcement.label' });

  return (
    <aside className={classes} aria-label={label}>
      <StickerTag tone="ink" tilted={false}>
        {label}
      </StickerTag>
      <span className={css.text}>
        <FormattedMessage id="HeroDrop.announcement.text" />
      </span>
      <NamedLink name="LandingPage" to={{ hash: '#grand-opening' }} className={css.link}>
        <FormattedMessage id="HeroDrop.announcement.link" />
      </NamedLink>
    </aside>
  );
};

export default AnnouncementBar;
