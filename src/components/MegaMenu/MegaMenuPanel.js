import React, { forwardRef, useEffect, useState } from 'react';
import classNames from 'classnames';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';

import { useConfiguration } from '../../context/configurationContext';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createSlug } from '../../util/urlHelpers';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { altTextFor } from '../../util/capeswapAltTextCore';
import { getPremiumPagePath, isPremiumOn } from '../../util/heroDropPremium';
import { getPromo, isGrandOpeningPromoOn } from '../../util/heroDropPromo';
import { isSiteLink } from '../../util/capeswapHomeSections';
import { menuKeys, pickPromo } from '../../util/capeswapMegaMenu';
import { getListingCardTranslations } from '../ListingCard/ListingCard.helpers';
import { useFamilyMode } from '../../util/capeswapFamilyMode';
import NamedLink from '../NamedLink/NamedLink';
import GrandOpeningTermsLink from '../GrandOpeningTermsLink/GrandOpeningTermsLink';
import ResponsiveImage from '../ResponsiveImage/ResponsiveImage';

import { loadMegaMenuPhoto, peekMegaMenuPhoto } from './megaMenuPhoto';
import css from './MegaMenuPanel.module.css';

const { Money } = sdkTypes;

const PHOTO_SIZES = '176px';

/**
 * The picture on the right of the promo card. A picture set in configMegaMenu.js, else the
 * newest listing of the menu's category with a photo (asked for when the menu first opens),
 * else the menu's emoji on a plain card. A gray shimmer shows while the listing is on its way.
 */
const PromoPhoto = props => {
  const { menu, emoji, image } = props;
  const dispatch = useDispatch();
  const config = useConfiguration();
  const intl = useIntl();
  const formatEstimate = useEstimateFormatter(intl);
  const hasOwnImage = typeof image === 'string' && image.trim() !== '';

  // CapeSwap Family Mode (10): while it is on, the photo is never of a mature listing
  const familyMode = useFamilyMode();
  const [photo, setPhoto] = useState(() => peekMegaMenuPhoto(menu.id, familyMode));

  useEffect(() => {
    if (hasOwnImage) {
      return undefined;
    }
    const loaded = peekMegaMenuPhoto(menu.id, familyMode);
    if (loaded.done) {
      setPhoto(loaded);
      return undefined;
    }
    let isCurrent = true;
    dispatch(loadMegaMenuPhoto({ menu, config, familyMode })).then(listing => {
      if (isCurrent) {
        setPhoto({ done: true, listing: listing || null });
      }
    });
    return () => {
      isCurrent = false;
    };
    // When the menu or Family Mode changes: the photos are asked for once per menu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu.id, hasOwnImage, familyMode]);

  if (hasOwnImage) {
    return (
      <span className={css.photo}>
        <img className={css.photoImage} src={image.trim()} alt="" />
      </span>
    );
  }

  if (!photo.done) {
    return <span className={css.shimmer} aria-hidden="true" />;
  }

  const listing = photo.listing;
  const listingImage = listing?.images?.[0];
  const variantPrefix = config.layout?.listingImage?.variantPrefix || 'listing-card';
  const variants = listingImage
    ? Object.keys(listingImage.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];

  if (!listing || variants.length === 0) {
    return (
      <span className={css.emojiCard} aria-hidden="true">
        {emoji}
      </span>
    );
  }

  const id = listing.id.uuid;
  const title = listing.attributes?.title || '';
  const { priceMessage, priceTooltip } = getListingCardTranslations(
    listing,
    config,
    intl,
    formatEstimate
  );

  return (
    <NamedLink
      className={css.photo}
      name="ListingPage"
      params={{ id, slug: createSlug(title) }}
      title={title}
    >
      <ResponsiveImage
        rootClassName={css.photoImage}
        alt={altTextFor(listing, listingImage)}
        image={listingImage}
        variants={variants}
        sizes={PHOTO_SIZES}
      />
      {priceMessage ? (
        <span className={css.priceChip} title={priceTooltip}>
          {priceMessage}
        </span>
      ) : null}
    </NamedLink>
  );
};

/**
 * The gray card on the right: a big headline, one line, a dark button and a picture.
 */
const PromoCard = props => {
  const { menu, emoji } = props;
  const intl = useIntl();
  const config = useConfiguration();

  const promo = pickPromo(menu, {
    premium: isPremiumOn(),
    grandOpening: isGrandOpeningPromoOn(),
  });
  if (!promo) {
    return null;
  }

  const keys = menuKeys(menu.id);
  const { code, percentOff, maxDiscountInCents } = getPromo();
  const values = {
    code,
    percent: percentOff,
    max: formatMoneyShort(intl, new Money(maxDiscountInCents || 0, config.currency)),
  };
  const text = part => intl.formatMessage({ id: keys.promo(promo.id, part) }, values);
  const buttonLink =
    promo.buttonLink === 'premium'
      ? getPremiumPagePath()
      : isSiteLink(promo.buttonLink)
      ? promo.buttonLink.trim()
      : null;

  return (
    <div className={css.promo}>
      <div className={css.promoText}>
        <p className={css.promoTitle}>{text('title')}</p>
        <p className={css.promoLine}>
          {text('text')}
          {promo.needs === 'grandOpening' ? (
            <>
              {' '}
              <GrandOpeningTermsLink />
            </>
          ) : null}
        </p>
        {buttonLink ? (
          <Link className={css.promoButton} to={buttonLink}>
            {text('button')}
          </Link>
        ) : null}
      </div>
      <div className={css.promoPhoto}>
        <PromoPhoto menu={menu} emoji={emoji} image={promo.image} />
      </div>
    </div>
  );
};

/**
 * CapeSwap: the big panel under the shop bar. Two columns of links (the Universes menu: the
 * universe tiles and one column), a "Shop all" link and a promo card on the right, and a row of
 * universe chips along the bottom. What it holds is in config/configMegaMenu.js; the words are in
 * en.json ("HeroDrop.megaMenu.").
 *
 * It is drawn only while open, so a closed menu costs nothing. ShopMenuBar decides when it opens
 * and closes.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.menu the menu from configMegaMenu.js
 * @param {Object} props.built the menu ready to draw (buildMenu() in util/capeswapMegaMenu.js)
 * @param {string} props.id the panel's id (the bar item's aria-controls)
 * @param {boolean} props.animate fade in: true when it opens, false when it takes over from
 *   another menu
 * @returns {JSX.Element}
 */
const MegaMenuPanel = forwardRef((props, ref) => {
  const { menu, built, id, animate, className, ...handlers } = props;
  const isUniverses = built.layout === 'universes';
  // A menu with no links is a small card with "Shop all" and the promo, never a wide empty
  // panel. It should not happen: tests and a warning in development watch for it.
  const isCompact = built.columns.length === 0 && built.tiles.length === 0;

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(css.root, { [css.animate]: animate }, className)}
      {...handlers}
    >
      <div className={classNames(css.card, { [css.cardCompact]: isCompact })}>
        <div
          className={classNames(css.body, {
            [css.bodyUniverses]: isUniverses,
            [css.bodyCompact]: isCompact,
          })}
        >
          {built.tiles.length > 0 ? (
            <ul className={css.tiles}>
              {built.tiles.map(tile => (
                <li
                  key={tile.key}
                  className={classNames(css.tileItem, { [css.tileItemAll]: tile.key === 'all' })}
                >
                  <Link
                    className={classNames(css.tile, { [css.tileAll]: tile.key === 'all' })}
                    to={tile.href}
                  >
                    {tile.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}

          {built.columns.map(column => {
            const headingId = `${id}-${column.key}`;
            return (
              <div key={column.key} className={css.column}>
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

          <div className={css.side}>
            {built.shopAllText ? (
              <Link className={css.shopAll} to={built.shopAllLink}>
                {built.shopAllText}
                <span className={css.chevron} aria-hidden="true">
                  ›
                </span>
              </Link>
            ) : null}
            <PromoCard menu={menu} emoji={built.emoji} />
          </div>
        </div>

        {built.chips.length > 0 ? (
          <div className={css.chipsRow}>
            <p className={css.chipsLabel} id={`${id}-universes`}>
              <FormattedMessage id="HeroDrop.megaMenu.shopByUniverse" />
            </p>
            <ul className={css.chips} aria-labelledby={`${id}-universes`}>
              {built.chips.map(chip => (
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
    </div>
  );
});

MegaMenuPanel.displayName = 'MegaMenuPanel';

export default MegaMenuPanel;
