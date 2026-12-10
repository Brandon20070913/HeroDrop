import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { useFeature22 } from '../../../../util/capeswapFeatures22';
import { loadFreshShots } from '../../../../util/capeswapShelfShots';
import configFeatures22 from '../../../../config/configFeatures22';
import ShelfShotTiles from '../../../../components/CapeSwapShelfShots/ShelfShotTiles';

import { HomeHeading, homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import css from './SectionFreshOnShelves.module.css';

/**
 * CapeSwap "Fresh on shelves" (22 features, 22): buyers' approved shelf photos on the home
 * page, newest first, each linking to the seller's shop. The row stays hidden until there are
 * 4 approved photos (config/configFeatures22.js, shelfShotsHomeMin). Every photo is a real
 * buyer's, approved by the owner on /admin: nothing is made up.
 *
 * It looks the photos up once the page runs in the browser, so the home page itself is not
 * slower.
 *
 * @component
 * @param {Object} props
 * @param {string} props.sectionId id of the section
 * @param {string?} props.className more style rules
 * @param {Function?} props.load for tests: finds the photos instead of loadFreshShots
 * @returns {JSX.Element|null}
 */
const SectionFreshOnShelves = props => {
  const { sectionId, className, load = loadFreshShots } = props;
  const intl = useIntl();
  const isOn = useFeature22('shelfShots');
  const [shots, setShots] = useState([]);

  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    let current = true;
    Promise.resolve(load())
      .then(found => {
        if (current && Array.isArray(found)) {
          setShots(found);
        }
      })
      .catch(() => null);
    return () => {
      current = false;
    };
  }, [isOn]);

  if (!isOn || shots.length < configFeatures22.shelfShotsHomeMin) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, css.root, className)}
      aria-labelledby={titleId}
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={<FormattedMessage id="HeroDrop.shelfShots.home.title" />}
          subtitle={<FormattedMessage id="HeroDrop.shelfShots.home.subtitle" />}
        />
        <ShelfShotTiles
          className={css.tiles}
          shots={shots.slice(0, configFeatures22.shelfShotsHomeMax)}
          linkToShop
          label={intl.formatMessage({ id: 'HeroDrop.shelfShots.home.title' })}
        />
      </div>
    </section>
  );
};

export default SectionFreshOnShelves;
