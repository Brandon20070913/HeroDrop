import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { useDisplayCurrency } from '../../../../context/displayCurrencyContext';
import { PRICE_MARK, labelBaseAmount } from '../../../../util/displayCurrency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { getPremiumPagePath, isPremiumOn } from '../../../../util/heroDropPremium';
import { TAB_COLLECTION, TAB_QUERY_PARAM } from '../../../../util/capeswapProfileView';
import { linkOfItem } from '../../../../util/capeswapHomeSections';
import { isSellFormPath } from '../../../../util/capeswapSellLink';
import configHomeSections from '../../../../config/configHomeSections';

import { SellLink } from '../../../../components';
import { HomeHeading, homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import css from './SectionBuildYourCollection.module.css';

const { Money } = sdkTypes;

// The two special link values in config/configHomeSections.js
const LINK_COLLECTION = 'collection';
const LINK_PREMIUM = 'premium';

/**
 * Where one button goes, or null when it should not show.
 *
 * @param {Object} button the button's settings
 * @param {Object} options
 * @param {string?} options.ownUserId the signed-in visitor's id
 * @param {boolean} options.premiumOn is Premium switched on
 * @returns {string|null}
 */
export const buttonLink = (button, { ownUserId, premiumOn }) => {
  if (button?.link === LINK_COLLECTION) {
    return ownUserId ? `/u/${ownUserId}?${TAB_QUERY_PARAM}=${TAB_COLLECTION}` : '/signup';
  }
  if (button?.link === LINK_PREMIUM) {
    return premiumOn ? getPremiumPagePath() : null;
  }
  return linkOfItem(button);
};

/**
 * CapeSwap Build Your Collection: a light warm gray band with a gentle slant at the top, the
 * title with the current year, one short line, and a grid of dark buttons with a small icon
 * each: 3 across on computers, 2 on tablets, 1 on phones. It sits right before Join the CapeSwap
 * Crew on the home page.
 *
 * The buttons are in config/configHomeSections.js; their words are text keys under
 * "HeroDrop.homeSections.buildYourCollection.".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionBuildYourCollection = props => {
  const { sectionId = 'build-your-collection', className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const currentUserId = useSelector(state => state.user?.currentUser?.id?.uuid || null);
  const { active: activeCurrency } = useDisplayCurrency();

  // The page from the server and the first draw in the browser are the same: the visitor's own
  // collection link is filled in once the page runs in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (configHomeSections.sections?.buildYourCollection === false) {
    return null;
  }

  const premiumOn = isPremiumOn();
  const ownUserId = mounted ? currentUserId : null;
  const buttons = (configHomeSections.buildYourCollection?.buttons || [])
    .map(button => ({ ...button, href: buttonLink(button, { ownUserId, premiumOn }) }))
    .filter(button => button?.id && button.href);
  if (buttons.length === 0) {
    return null;
  }

  // User friction #18: "Under US$25" while the visitor sees prices in another currency
  const priceOf = button =>
    button.maxPrice
      ? labelBaseAmount(
          formatMoneyShort(intl, new Money(button.maxPrice * 100, config.currency)),
          activeCurrency
        )
      : '';
  const titleId = `${sectionId}-title`;

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, css.root, className)}
      aria-labelledby={titleId}
    >
      <div className={css.band}>
        <div className={css.content}>
          <HomeHeading
            titleId={titleId}
            title={<FormattedMessage id="HeroDrop.homeSections.buildYourCollection.title" />}
            subtitle={<FormattedMessage id="HeroDrop.homeSections.buildYourCollection.subtitle" />}
          />
          <ul className={css.grid} role="list">
            {buttons.map(button => {
              // "Start selling" follows the site's sell link rule (util/capeswapSellLink.js)
              const ButtonLink = isSellFormPath(button.href) ? SellLink : Link;
              return (
                <li key={button.id} className={css.item}>
                  <ButtonLink className={css.button} to={button.href}>
                    {button.emoji ? (
                      <span className={css.emoji} aria-hidden="true">
                        {button.emoji}
                      </span>
                    ) : null}
                    <span className={css.label} {...(button.maxPrice ? PRICE_MARK : {})}>
                      <FormattedMessage
                        id={`HeroDrop.homeSections.buildYourCollection.button.${button.id}`}
                        values={{ price: priceOf(button) }}
                      />
                    </span>
                  </ButtonLink>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
};

export default SectionBuildYourCollection;
