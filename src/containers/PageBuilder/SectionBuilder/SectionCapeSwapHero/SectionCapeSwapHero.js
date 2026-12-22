import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { heroTrustPoints } from '../../../../util/capeswapHeroPoints';
import { useBuyingClosed } from '../../../../util/capeswapLaunchMode';
import { NamedLink, SellLink } from '../../../../components';
import PerkIcon from '../../../../components/PerkIcon/PerkIcon';

import css from './SectionCapeSwapHero.module.css';

/**
 * CapeSwap: the hero at the very top of the home page (fix #8 of the "50 fixes" job).
 *
 * Since Rival Radar finding 9 its words are the first slide of the news slider (SectionNews.js),
 * so the page says what CapeSwap is before anything else, and only once. This section shows only
 * while the slider is switched off (config/configHomeSections.js, sections.news): then
 * LandingPage.js puts its place first on the home page.
 *
 * In this order: the headline, the line under it, three trust points with small icons, and the
 * "Start selling" and "Browse listings" buttons ("Shop now" once buying is open).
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
  const points = heroTrustPoints();
  const buyingClosed = useBuyingClosed();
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
                <FormattedMessage
                  id={`HeroDrop.capeswapHero.point.${point.id}`}
                  values={point.values}
                />
              </li>
            ))}
          </ul>
          <div className={css.buttons}>
            <SellLink className={css.sellButton}>
              <FormattedMessage id="HeroDrop.capeswapHero.startSelling" />
            </SellLink>
            <NamedLink name="SearchPage" className={css.shopButton}>
              <FormattedMessage
                id={buyingClosed ? 'HeroDrop.capeswapHero.browse' : 'HeroDrop.capeswapHero.shopNow'}
              />
            </NamedLink>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SectionCapeSwapHero;
