import React, { useEffect, useRef } from 'react';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import configMegaMenu from '../../config/configMegaMenu';
import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { getResolvedCustomLinks } from '../../util/customLinks';
import { buildMenu, findMenuFor, warnAboutMenuProblems } from '../../util/capeswapMegaMenu';
import { useShopBarName } from '../../util/capeswapShopBarNames';
import { useHeaderRoom } from '../../util/capeswapHeaderRoom';
import { findRouteByRouteName, pathByRouteName } from '../../util/routes';
import { FormattedMessage, useIntl } from '../../util/reactIntl';

import ExternalLink from '../ExternalLink/ExternalLink';
import NamedLink from '../NamedLink/NamedLink';
import MegaMenuPanel from '../MegaMenu/MegaMenuPanel';
import { useMegaMenu } from '../MegaMenu/useMegaMenu';

import css from './ShopMenuBar.module.css';

// A link with exactly this text is shown in red
const DEALS_TEXT = 'Deals';

/**
 * A bar item that opens a menu. It is the same link as the others (same address, same look).
 * Whether its menu is open is said by the keyboard button after it (MenuToggle): Enter on this
 * link goes to the page, so it does not claim to open anything.
 */
const MenuBarLink = props => {
  const { linkConfig, className, linkProps } = props;
  const routeConfiguration = useRouteConfiguration();
  // New 12 (1): in the picked language
  const text = useShopBarName()(linkConfig);
  const { type, href, route } = linkConfig;

  if (type === 'internal' && route) {
    const { name, params, to } = route;
    const pathname = pathByRouteName(name, routeConfiguration, params);
    // Like the other links: the next page starts loading when the mouse is over the link
    const preload = () => {
      const Page = findRouteByRouteName(name, routeConfiguration)?.component;
      if (Page?.preload) {
        Page.preload();
      }
    };
    return (
      <Link
        to={{ pathname, ...to }}
        className={className}
        onMouseOver={preload}
        onTouchStart={preload}
        {...linkProps}
      >
        {text}
      </Link>
    );
  }
  // A link to another site, as ExternalLink makes it (a new tab), with the menu's attributes
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer" {...linkProps}>
      {text}
    </a>
  );
};

/**
 * The keyboard way into a menu: a small button right after the bar item's link. It is hidden
 * until Tab reaches it, so the bar looks the same to the mouse and on touch screens. Enter or
 * Space opens the menu (or closes it), and the next Tab is the menu's first link. It says
 * whether the menu is open (aria-expanded) and which panel that is (aria-controls).
 */
const MenuToggle = props => {
  const { linkConfig, isOpen, panelId, toggleProps } = props;
  const intl = useIntl();
  const name = useShopBarName()(linkConfig);
  return (
    <button
      type="button"
      className={css.menuToggle}
      aria-label={intl.formatMessage({ id: 'HeroDrop.shopMenu.toggle' }, { name })}
      aria-expanded={isOpen}
      {...(isOpen ? { 'aria-controls': panelId } : {})}
      {...toggleProps}
    >
      <svg
        className={css.menuToggleIcon}
        viewBox="0 0 10 6"
        width="10"
        height="6"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M1 1l4 4 4-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
};

const ShopMenuLink = ({ linkConfig, menuProps }) => {
  const { type, href, route } = linkConfig;
  // New 12 (1): in the picked language
  const text = useShopBarName()(linkConfig);
  const classes = classNames(css.link, {
    [css.dealsLink]: linkConfig.text === DEALS_TEXT,
    [css.linkOpen]: menuProps?.isOpen,
  });

  if (menuProps) {
    return <MenuBarLink linkConfig={linkConfig} className={classes} {...menuProps} />;
  }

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
 *    An item with a menu in config/configMegaMenu.js opens a big panel under the row
 *    (MegaMenuPanel). How it opens and closes is in MegaMenu/useMegaMenu.js.
 * 2. The gray guarantee strip: one short line. Off by default since the "50 fixes" job:
 *    the Guarantee line is now one of the messages of the slim top bar (AnnouncementBar).
 *    The style guide can still show the strip with showGuaranteeStrip={true}.
 *
 * On the home page, the content pages and the search page the bar is part of the header block
 * that stays at the top of the window (inStickyHeader), so the header never slides over it and
 * every link can be clicked anywhere on it, at any scroll position (RR-14). The other layouts
 * place it under the header, where it scrolls away with the page.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {boolean?} props.showGuaranteeStrip true draws the gray strip (off by default)
 * @param {boolean?} props.inStickyHeader true when the bar is drawn inside the block that stays
 *   at the top of the window, together with the header
 * @returns {JSX.Element|null} the bar, or nothing when there are no links and the strip is off
 */
const ShopMenuBar = props => {
  const { className, rootClassName, showGuaranteeStrip = false, inStickyHeader = false } = props;
  const rootRef = useRef(null);
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  const megaMenu = useMegaMenu({
    openDelayMs: configMegaMenu.openDelayMs,
    closeDelayMs: configMegaMenu.closeDelayMs,
  });

  // Console order: the list is used as it comes from Console.
  const links = getResolvedCustomLinks(config?.topbar?.customLinks, routeConfiguration);
  const hasLinks = links.length > 0;
  const listingFields = config?.listing?.listingFields;

  // CapeSwap: every menu shows all its links, also those whose search finds nothing yet. In
  // development a console warning names a menu that would open with no links, or whose links
  // use a category id Console doesn't have.
  const linksKey = links.map(l => `${l.text}|${l.href}`).join(',');
  const categories = config?.categoryConfiguration?.categories;
  useEffect(() => {
    warnAboutMenuProblems({ barLinks: links, intl, listingFields, categories });
    // Once per set of bar links and Console lists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linksKey, listingFields, categories]);

  // Tells the page how much room the whole header block takes, whatever its height is now
  useHeaderRoom(rootRef, inStickyHeader && hasLinks);

  if (!hasLinks && !showGuaranteeStrip) {
    return null;
  }

  const classes = classNames(rootClassName || css.root, className, {
    [css.inStickyHeader]: inStickyHeader,
  });

  return (
    <div className={classes} ref={rootRef}>
      {hasLinks ? (
        <nav
          ref={megaMenu.navRef}
          className={css.menu}
          aria-label={intl.formatMessage({ id: 'HeroDrop.shopMenu.label' })}
          {...megaMenu.navProps}
        >
          <ul className={css.links}>
            {links.map((linkConfig, index) => {
              const key = `${index}`;
              const menu = findMenuFor(linkConfig);
              const isOpen = !!menu && megaMenu.openKey === key;
              const panelId = `shop-menu-${menu?.id || key}`;
              const menuProps = menu
                ? { isOpen, panelId, linkProps: megaMenu.itemProps(key, true) }
                : null;
              return (
                <li
                  className={css.item}
                  key={`${linkConfig.text}_${index}`}
                  {...megaMenu.itemWrapperProps(key, !!menu)}
                >
                  <ShopMenuLink linkConfig={linkConfig} menuProps={menuProps} />
                  {menu ? (
                    <MenuToggle
                      linkConfig={linkConfig}
                      isOpen={isOpen}
                      panelId={panelId}
                      toggleProps={megaMenu.toggleProps(key)}
                    />
                  ) : null}
                  {isOpen ? (
                    <MegaMenuPanel
                      id={panelId}
                      menu={menu}
                      built={buildMenu(menu, { intl, listingFields })}
                      animate={megaMenu.animate}
                      {...megaMenu.panelProps}
                    />
                  ) : null}
                </li>
              );
            })}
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
