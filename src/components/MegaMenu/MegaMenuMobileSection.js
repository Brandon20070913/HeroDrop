import React, { useState } from 'react';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { buildMenu, menuSearchLinks } from '../../util/capeswapMegaMenu';
import { findsNothing, useSearchCounts } from '../../util/capeswapSearchCounts';

import css from './MegaMenuMobileSection.module.css';

/**
 * CapeSwap: one shop bar item in the phone menu, as a drawer. Its name opens and closes it;
 * inside are the same links as the big menu on a computer (config/configMegaMenu.js): "Shop
 * all", each column with its heading, and the universes. There is no promo card on phones.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.linkConfig the Top bar link from Console: { text, ... }
 * @param {Object} props.menu its menu from configMegaMenu.js
 * @param {string?} props.className more style rules for the <li>
 * @returns {JSX.Element} an <li> for the phone menu's list
 */
const MegaMenuMobileSection = props => {
  const { linkConfig, menu, className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const [isOpen, setIsOpen] = useState(false);

  const drawerId = `phone-menu-${menu.id}`;
  const listingFields = config?.listing?.listingFields;
  // CapeSwap (fix #3): links that find nothing are left out (counts asked for when it opens)
  useSearchCounts(
    isOpen ? menuSearchLinks(buildMenu(menu, { intl, listingFields })) : [],
    { listingTypes: config?.listing?.listingTypes, currency: config?.currency },
    { enabled: isOpen }
  );
  const built = isOpen ? buildMenu(menu, { intl, listingFields, findsNothing }) : null;

  // The Universes menu's tiles and the other menus' chips are both shown as chips here
  const universeChips = built
    ? [...built.tiles.map(t => ({ key: t.key, text: t.label, href: t.href })), ...built.chips]
    : [];

  return (
    <li className={classNames(css.root, className)}>
      <button
        type="button"
        className={css.toggle}
        aria-expanded={isOpen}
        aria-controls={isOpen ? drawerId : undefined}
        onClick={() => setIsOpen(open => !open)}
      >
        <span className={css.toggleText}>{linkConfig.text}</span>
        <span className={classNames(css.chevron, { [css.chevronOpen]: isOpen })} aria-hidden="true">
          <svg width="12" height="8" viewBox="0 0 12 8" focusable="false">
            <path
              d="M1 1.5 6 6.5l5-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {built ? (
        <div id={drawerId} className={css.drawer}>
          {built.shopAllText ? (
            <Link className={css.shopAll} to={built.shopAllLink}>
              {built.shopAllText}
              <span aria-hidden="true">›</span>
            </Link>
          ) : null}

          {built.columns.map(column => {
            const headingId = `${drawerId}-${column.key}`;
            return (
              <div key={column.key} className={css.group}>
                {column.title ? (
                  <p className={css.heading} id={headingId}>
                    {column.title}
                  </p>
                ) : null}
                <ul className={css.links} aria-labelledby={column.title ? headingId : undefined}>
                  {column.links.map(link => (
                    <li key={link.key}>
                      <Link className={css.link} to={link.href}>
                        {link.text}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          {universeChips.length > 0 ? (
            <div className={css.group}>
              <p className={css.heading} id={`${drawerId}-universes`}>
                <FormattedMessage id="HeroDrop.megaMenu.shopByUniverse" />
              </p>
              <ul className={css.chips} aria-labelledby={`${drawerId}-universes`}>
                {universeChips.map(chip => (
                  <li key={chip.key}>
                    <Link className={css.chip} to={chip.href}>
                      {chip.text}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
};

export default MegaMenuMobileSection;
