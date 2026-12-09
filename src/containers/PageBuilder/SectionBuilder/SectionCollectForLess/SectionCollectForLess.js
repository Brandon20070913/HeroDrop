import React from 'react';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { getPromo, isGrandOpeningPromoOn } from '../../../../util/heroDropPromo';
import { isSiteLink, linkOfItem } from '../../../../util/capeswapHomeSections';
import configHomeSections from '../../../../config/configHomeSections';

import { homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import { CollectionButtons } from '../SectionBuildYourCollection/SectionBuildYourCollection';
import css from './SectionCollectForLess.module.css';

const { Money } = sdkTypes;

// Where each of the four tiles sits in the mosaic
const TILE_PLACES = [css.tallLeft, css.tallMiddle, css.shortTop, css.shortBottom];

/**
 * The tiles to show: the four from the settings, with the grand opening tile swapped for its
 * stand-in while the offer is off. A tile without a link to a page of this site is left out.
 */
const tilesOf = (settings, offerIsOn) =>
  (settings?.tiles || [])
    .map(tile => (tile?.id === 'grandOpening' && !offerIsOn ? settings.tileWhenOfferIsOff : tile))
    .map(tile => ({ ...tile, href: linkOfItem(tile) }))
    .filter(tile => tile?.id && tile.href)
    .slice(0, 4);

/**
 * CapeSwap Collect For Less: a full-width dark band with slanted edges. At the top, the title on
 * two lines, one sentence and an underlined "SEE ALL" (lowest price first). Under it, four photo
 * tiles that hang over the band's bottom edge: two tall ones and two short ones stacked.
 *
 * The grand opening tile names the offer's real numbers (config/heroDropPromo.js) and is swapped
 * for "Fresh drops" while the offer is off. Links and pictures: config/configHomeSections.js.
 *
 * Since the "50 fixes" job (#2) the Build Your Collection shortcut buttons sit under the tiles,
 * in this same section (switch: sections.buildYourCollection in configHomeSections.js).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionCollectForLess = props => {
  const { sectionId = 'collect-for-less', className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const settings = configHomeSections.collectForLess || {};

  const offerIsOn = isGrandOpeningPromoOn();
  const tiles = tilesOf(settings, offerIsOn);
  if (configHomeSections.sections?.collectForLess === false || tiles.length === 0) {
    return null;
  }

  const { percentOff, maxDiscountInCents } = getPromo();
  const dollars = amount => formatMoneyShort(intl, new Money(amount * 100, config.currency));
  const tileValues = tile => ({
    percent: percentOff,
    max: formatMoneyShort(intl, new Money(maxDiscountInCents || 0, config.currency)),
    price: tile.maxPrice ? dollars(tile.maxPrice) : '',
  });

  const titleId = `${sectionId}-title`;
  const seeAllLink = isSiteLink(settings.seeAllLink) ? settings.seeAllLink : '/s?sort=-price';

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, css.root, className)}
      aria-labelledby={titleId}
    >
      <div className={css.band}>
        <div className={css.content}>
          <div className={css.intro}>
            <h2 id={titleId} className={css.title}>
              <span className={css.titleLine}>
                <FormattedMessage id="HeroDrop.homeSections.collectForLess.titleLine1" />
              </span>{' '}
              <span className={css.titleLine}>
                <FormattedMessage id="HeroDrop.homeSections.collectForLess.titleLine2" />
              </span>
            </h2>
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.homeSections.collectForLess.text" />
            </p>
            <Link
              className={css.seeAll}
              to={seeAllLink}
              aria-label={intl.formatMessage({
                id: 'HeroDrop.homeSections.collectForLess.seeAllLabel',
              })}
            >
              <FormattedMessage id="HeroDrop.homeSections.seeAll" />
            </Link>
          </div>

          <ul className={css.mosaic} role="list">
            {tiles.map((tile, i) => (
              <li key={tile.id} className={classNames(css.tileItem, TILE_PLACES[i])}>
                <Link className={css.tile} to={tile.href}>
                  {tile.image && isSiteLink(tile.image) ? (
                    <img
                      className={css.image}
                      src={tile.image}
                      {...(isSiteLink(tile.imageSmall)
                        ? {
                            // Phones get the 400px photo (fix #12)
                            srcSet: `${tile.imageSmall} 400w, ${tile.image} 800w`,
                            sizes: '(max-width: 767px) 50vw, 330px',
                          }
                        : {})}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                  <span className={css.words}>
                    <span className={css.label}>
                      <FormattedMessage
                        id={`HeroDrop.homeSections.collectForLess.tile.${tile.id}`}
                        values={tileValues(tile)}
                      />
                    </span>
                    {tile.id === 'grandOpening' ? (
                      <span className={css.small}>
                        <FormattedMessage
                          id="HeroDrop.homeSections.collectForLess.tile.grandOpening.text"
                          values={tileValues(tile)}
                        />
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {configHomeSections.sections?.buildYourCollection === false ? null : (
        <div className={css.buttons}>
          <CollectionButtons
            label={intl.formatMessage({ id: 'HeroDrop.homeSections.collectForLess.moreWays' })}
          />
        </div>
      )}
    </section>
  );
};

export default SectionCollectForLess;
