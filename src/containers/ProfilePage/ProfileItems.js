import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import {
  COLLECTION_KEYS,
  COLLECTION_PRIVATE_KEYS,
  STICKER_FOR_SALE,
  STICKER_WANTED,
  itemTrend,
  ownerValueOf,
  toMoney,
  valueForViewer,
} from '../../util/capeswapCollection';
import { getPlaceholderTintIndex } from '../../util/heroDropListing';

import { ResponsiveImage } from '../../components';

import css from './ProfileItems.module.css';

const TINTS = ['tintRed', 'tintBlue', 'tintYellow', 'tintPurple'];

/**
 * The sticker on an item photo: tilted Bangers on yellow (FOR SALE, WANTED, HOT, PRICE DROP).
 */
export const ItemSticker = props => {
  const { kind } = props;
  const intl = useIntl();
  if (!kind) {
    return null;
  }
  return (
    <span className={css.sticker}>
      {intl.formatMessage({ id: `HeroDrop.profile.sticker.${kind}` })}
    </span>
  );
};

/**
 * "+8% 1y": blue when up, #A33E0C when down, gray when flat.
 */
export const TrendText = props => {
  const { trend } = props;
  const intl = useIntl();
  if (!trend) {
    return null;
  }
  const { percent, period } = trend;
  const className = percent > 0 ? css.trendUp : percent < 0 ? css.trendDown : css.trendFlat;
  return (
    <span className={className}>
      {intl.formatMessage(
        { id: 'HeroDrop.profile.trend' },
        {
          sign: percent > 0 ? '+' : percent < 0 ? '−' : '',
          percent: Math.abs(percent),
          period: intl.formatMessage({ id: `HeroDrop.profile.trend.${period}` }),
        }
      )}
    </span>
  );
};

/**
 * The photo square: the item's first photo, or a pastel dotted tile with a word in it.
 */
const ItemPhoto = props => {
  const { image, tintKey, placeholder, sticker, alt } = props;
  const tint = TINTS[getPlaceholderTintIndex(tintKey) % TINTS.length];
  return (
    <div className={classNames(css.photo, css[tint])}>
      {image ? (
        <ResponsiveImage
          rootClassName={css.image}
          alt={alt}
          image={image}
          variants={['listing-card', 'listing-card-2x']}
          sizes="(max-width: 549px) 100vw, (max-width: 1023px) 50vw, 400px"
        />
      ) : (
        <span className={css.placeholder}>{placeholder}</span>
      )}
      <ItemSticker kind={sticker} />
    </div>
  );
};

/**
 * CapeSwap: a card in the Collection tab. Square photo with 22px corners, a FOR SALE sticker
 * when the owner is selling it, the title, "Category · Condition", and the value with its trend
 * when this viewer may see values. Never a link to buy, never a way to message.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.item the collection item
 * @param {Object} props.view from profileView()
 * @param {string?} props.sticker
 * @param {Function?} props.categoryName (id) => label
 * @param {Function?} props.conditionName (id) => label
 * @param {Function?} props.onEdit owner only
 * @param {Function?} props.onSell owner only
 * @param {boolean?} props.sellInProgress
 * @returns {JSX.Element}
 */
export const CollectionItemCard = props => {
  const {
    item,
    view,
    sticker,
    categoryName,
    conditionName,
    onEdit,
    onSell,
    sellInProgress,
    now,
  } = props;
  const intl = useIntl();
  const { title, publicData = {}, privateData = {} } = item.attributes || {};
  const value = valueForViewer(item, view);
  const money = toMoney(value);
  // Trends need the value history, which only the owner's own copy has
  const trend = view.isOwner
    ? itemTrend(privateData[COLLECTION_PRIVATE_KEYS.valueHistory], ownerValueOf(item)?.amount, now)
    : null;
  const paid = view.canSeePaidPrice
    ? toMoney(privateData[COLLECTION_PRIVATE_KEYS.paidPrice])
    : null;
  const category = categoryName(publicData[COLLECTION_KEYS.category]);
  const condition = conditionName(publicData[COLLECTION_KEYS.condition]);
  const meta = [category, condition].filter(Boolean).join(' · ');
  const isForSale = sticker === STICKER_FOR_SALE;

  return (
    <article className={css.card}>
      <ItemPhoto
        image={item.images?.[0]}
        tintKey={item.id?.uuid}
        placeholder={category || intl.formatMessage({ id: 'HeroDrop.profile.collection.noPhoto' })}
        sticker={sticker}
        alt={title}
      />
      <div className={css.info}>
        <h3 className={css.title}>{title}</h3>
        {meta ? <p className={css.meta}>{meta}</p> : null}
        {money ? (
          <div className={css.valueRow}>
            <span className={css.value}>{formatMoneyShort(intl, money)}</span>
            <TrendText trend={trend} />
          </div>
        ) : null}
        {paid ? (
          <p className={css.meta}>
            {intl.formatMessage(
              { id: 'HeroDrop.profile.collection.paid' },
              { amount: formatMoneyShort(intl, paid) }
            )}
          </p>
        ) : null}
      </div>
      {view.canEditCollection ? (
        <div className={css.ownerActions}>
          <button type="button" className={css.quietPill} onClick={() => onEdit(item)}>
            {intl.formatMessage({ id: 'HeroDrop.profile.collection.edit' })}
          </button>
          {isForSale ? null : (
            <button
              type="button"
              className={css.linkButton}
              onClick={() => onSell(item)}
              disabled={sellInProgress}
            >
              {intl.formatMessage({
                id: sellInProgress
                  ? 'HeroDrop.profile.collection.selling'
                  : 'HeroDrop.profile.collection.sellThis',
              })}
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
};

/**
 * CapeSwap: a card in the Wishlist tab (owner only): a pastel tile with the category and a
 * WANTED sticker, the title and the most the owner would pay.
 */
export const WishCard = props => {
  const { wish, categoryName, onRemove, removeInProgress } = props;
  const intl = useIntl();
  const category = categoryName(wish.category);
  const max = toMoney(wish.maxPrice);
  return (
    <article className={css.card}>
      <ItemPhoto
        tintKey={wish.id}
        placeholder={
          category || intl.formatMessage({ id: 'HeroDrop.profile.wishlist.anyCategory' })
        }
        sticker={STICKER_WANTED}
      />
      <div className={css.info}>
        <h3 className={css.title}>{wish.title}</h3>
        {category ? <p className={css.meta}>{category}</p> : null}
        {max ? (
          <div className={css.valueRow}>
            <span className={css.value}>
              {intl.formatMessage(
                { id: 'HeroDrop.profile.wishlist.upTo' },
                { amount: formatMoneyShort(intl, max) }
              )}
            </span>
          </div>
        ) : null}
      </div>
      <div className={css.ownerActions}>
        <button
          type="button"
          className={css.linkButton}
          onClick={() => onRemove(wish)}
          disabled={removeInProgress}
        >
          {intl.formatMessage({ id: 'HeroDrop.profile.wishlist.remove' })}
        </button>
      </div>
    </article>
  );
};

/**
 * The first tile of the owner's grid: "+ Add an item" (or "+ Add a wish").
 */
export const AddTile = props => {
  const { label, onClick } = props;
  return (
    <button type="button" className={css.addTile} onClick={onClick}>
      <span className={css.addIcon} aria-hidden="true">
        +
      </span>
      {label}
    </button>
  );
};

/**
 * A message in place of the cards when a tab is empty.
 */
export const EmptyTab = props => {
  const { children } = props;
  return <div className={css.empty}>{children}</div>;
};

export default CollectionItemCard;
