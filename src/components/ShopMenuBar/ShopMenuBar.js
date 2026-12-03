import React from 'react';
import classNames from 'classnames';

import configHeroDrop from '../../config/configHeroDrop';
import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { getResolvedCustomLinks } from '../../util/customLinks';
import { FormattedMessage, useIntl } from '../../util/reactIntl';

import ExternalLink from '../ExternalLink/ExternalLink';
import NamedLink from '../NamedLink/NamedLink';

import css from './ShopMenuBar.module.css';

// A link with exactly this text is shown in red
const DEALS_TEXT = 'Deals';

const ShopMenuLink = ({ linkConfig }) => {
  const { text, type, href, route } = linkConfig;
  const classes = classNames(css.link, { [css.dealsLink]: text === DEALS_TEXT });

  // Note: if the config contains 'route' keyword,
  // then in-app linking config has been resolved already.
  if (type === 'internal' && route) {
    const { name, params, to } = route;
    return (
      <NamedLink name={name} params={params} to={to} className={classes}>
        {text}
      </NamedLink>
    );
  }
  return (
    <ExternalLink href={href} className={classes}>
      {text}
    </ExternalLink>
  );
};

/**
 * HeroDrop: the two rows right under the dark header.
 *
 * 1. The white Shop menu row. It shows every link the owner added in Console
 *    (Content > Top bar), in the order they have in Console. When there are too many
 *    links for one line, the row wraps onto a second line. It is for desktop widths:
 *    on phones the same links are in the slide-out menu.
 * 2. The gray guarantee strip: one short line. It is shown when showGuaranteeStrip
 *    is true in config/configHeroDrop.js.
 *
 * The page layouts place this bar under the header, so it scrolls away with the page
 * while the dark header row stays at the top of the window.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {boolean?} props.showGuaranteeStrip overrides the switch in configHeroDrop.js
 * @returns {JSX.Element|null} the bar, or nothing when there are no links and the strip is off
 */
const ShopMenuBar = props => {
  const {
    className,
    rootClassName,
    showGuaranteeStrip = configHeroDrop.showGuaranteeStrip === true,
  } = props;
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();

  // Console order: the list is used as it comes from Console.
  const links = getResolvedCustomLinks(config?.topbar?.customLinks, routeConfiguration);
  const hasLinks = links.length > 0;

  if (!hasLinks && !showGuaranteeStrip) {
    return null;
  }

  const classes = classNames(rootClassName || css.root, className);

  return (
    <div className={classes}>
      {hasLinks ? (
        <nav
          className={css.menu}
          aria-label={intl.formatMessage({ id: 'HeroDrop.shopMenu.label' })}
        >
          <ul className={css.links}>
            {links.map((linkConfig, index) => (
              <li className={css.item} key={`${linkConfig.text}_${index}`}>
                <ShopMenuLink linkConfig={linkConfig} />
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {showGuaranteeStrip ? (
        <p className={css.guaranteeStrip}>
          <FormattedMessage id="HeroDrop.guaranteeStrip" />
        </p>
      ) : null}
    </div>
  );
};

export default ShopMenuBar;
