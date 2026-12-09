import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { getMoneyPercents } from '../../../../util/capeswapMoney';
import { NamedLink } from '../../../../components';
import PerkIcon from '../../../../components/PerkIcon/PerkIcon';

import css from './SectionCapeSwapHero.module.css';

/**
 * The trust points under the hero's line, in order. "No buyer fees" shows only while buyers
 * really pay no CapeSwap fee (buyerFeePercent in config/configMoney.js is 0).
 *
 * @param {number?} buyerFeePercent the buyer fee from config/configMoney.js
 * @returns {Array<{ id: string, icon: string }>} the points to show
 */
export const heroTrustPoints = buyerFeePercent => [
  { id: 'guarantee', icon: 'guarantee' },
  ...(Number(buyerFeePercent) === 0 ? [{ id: 'noBuyerFees', icon: 'freeToList' }] : []),
  { id: 'realCollectors', icon: 'trusted' },
];

/**
 * CapeSwap: the hero at the very top of the home page (fix #8 of the "50 fixes" job). The site
 * draws it itself: LandingPage.js puts its place first on the home page.
 *
 * In this order: the headline, the line under it, three trust points with small icons, and the
 * "Shop now" and "Start selling" buttons. The universe tiles follow right under it.
 *
 * Words: text keys under "HeroDrop.capeswapHero." in src/translations/en.json.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.sectionId id of the section
 * @returns {JSX.Element} the hero
 */
const SectionCapeSwapHero = props => {
  const { sectionId, className, rootClassName } = props;
  const points = heroTrustPoints(getMoneyPercents().buyerFee);
  const headingId = `${sectionId}-title`;

  return (
    <section
      id={sectionId}
      className={classNames(rootClassName || css.root, className)}
      aria-labelledby={headingId}
    >
      <div className={css.content}>
        <div className={css.panel}>
          <h1 id={headingId} className={css.title}>
            <FormattedMessage id="HeroDrop.capeswapHero.title" />
          </h1>
          <p className={css.line}>
            <FormattedMessage id="HeroDrop.capeswapHero.line" />
          </p>
          <ul className={css.points}>
            {points.map(point => (
              <li key={point.id} className={css.point}>
                <span className={css.pointIcon} aria-hidden="true">
                  <PerkIcon name={point.icon} size={18} />
                </span>
                <FormattedMessage id={`HeroDrop.capeswapHero.point.${point.id}`} />
              </li>
            ))}
          </ul>
          <div className={css.buttons}>
            <NamedLink name="SearchPage" className={css.shopButton}>
              <FormattedMessage id="HeroDrop.capeswapHero.shopNow" />
            </NamedLink>
            <NamedLink name="NewListingPage" className={css.sellButton}>
              <FormattedMessage id="HeroDrop.capeswapHero.startSelling" />
            </NamedLink>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SectionCapeSwapHero;
