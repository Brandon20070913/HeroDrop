import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import {
  CAPESWAP_SOURCE,
  COLLECTION_KEYS,
  COLLECTION_PRIVATE_KEYS,
  STICKER_FOR_SALE,
  STICKER_WANTED,
  capeswapSuggestionOf,
  formatValueAmount,
  gainVsPaid,
  itemTrend,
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
 * Where a CapeSwap value comes from: "Based on 3 CapeSwap sales · updated Dec 7".
 *
 * @param {Object} intl
 * @param {{sales: number, updatedAt: string}} value
 * @returns {string}
 */
export const capeswapSourceText = (intl, value) => {
  const day = typeof value?.updatedAt === 'string' ? value.updatedAt.slice(0, 10) : null;
  const date = day
    ? intl.formatDate(new Date(`${day}T12:00:00Z`), {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : null;
  return intl.formatMessage(
    {
      id: date
        ? 'HeroDrop.profile.value.basedOnSales'
        : 'HeroDrop.profile.value.basedOnSalesNoDate',
    },
    { count: value?.sales || 0, date }
  );
};

/**
 * A value as text in the currency picked in the header, with "approx." when converted.
 */
const ValueText = props => {
  const { amount, display, className } = props;
  const intl = useIntl();
  const { text, converted } = formatValueAmount(intl, amount, { display });
  return (
    <span className={className}>
      {text}
      {converted ? (
        <span className={css.approx}>
          {' '}
          {intl.formatMessage({ id: 'HeroDrop.currency.approx' })}
        </span>
      ) : null}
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
 * when the owner is selling it, the title, "Category · Condition", and the value when this
 * viewer may see values. Never a link to buy, never a way to message.
 *
 * The owner also sees where the value comes from ("Your estimate", or the CapeSwap value with
 * how many sales it is based on), a CapeSwap value to use when there is one, what they paid
 * and the gain or loss against it. Visitors see a value only while the owner shows values, and
 * then only the value and its source.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.item the collection item
 * @param {Object} props.view from profileView()
 * @param {string?} props.sticker
 * @param {Function?} props.categoryName (id) => label
 * @param {Function?} props.conditionName (id) => label
 * @param {Object?} props.display { code, rate } from the currency picker, or null
 * @param {Function?} props.onEdit owner only
 * @param {Function?} props.onEditValue owner only: opens "Edit value"
 * @param {Function?} props.onUseValue owner only: "Use this value"
 * @param {Function?} props.onSell owner only
 * @param {boolean?} props.sellInProgress
 * @param {boolean?} props.valueInProgress
 * @param {Date?} props.now
 * @returns {JSX.Element}
 */
export const CollectionItemCard = props => {
  const {
    item,
    view,
    sticker,
    categoryName,
    conditionName,
    display = null,
    onEdit,
    onEditValue,
    onUseValue,
    onSell,
    sellInProgress,
    valueInProgress,
    now,
  } = props;
  const intl = useIntl();
  const { title, publicData = {}, privateData = {} } = item.attributes || {};
  const isOwner = !!view.isOwner;
  const value = valueForViewer(item, view);
  const isCapeswap = value?.source === CAPESWAP_SOURCE;
  // Trends need the CapeSwap value history, which only the owner's own copy has
  const trend = isOwner ? itemTrend(item, now) : null;
  const suggestion = isOwner ? capeswapSuggestionOf(item) : null;
  const showSuggestion =
    !!suggestion && !isCapeswap && (!value || value.amount !== suggestion.amount);
  const paid = view.canSeePaidPrice
    ? toMoney(privateData[COLLECTION_PRIVATE_KEYS.paidPrice])
    : null;
  const gain = view.canSeePaidPrice && paid ? gainVsPaid(item) : null;
  const category = categoryName(publicData[COLLECTION_KEYS.category]);
  const condition = conditionName(publicData[COLLECTION_KEYS.condition]);
  const meta = [category, condition].filter(Boolean).join(' · ');
  const isForSale = sticker === STICKER_FOR_SALE;
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.profile.item.${id}` }, values);

  // Next to the value: the trend for an item on CapeSwap value, otherwise where it comes from
  const sourceLabel = isOwner
    ? t(isCapeswap ? 'sourceCapeswap' : 'sourceEstimate')
    : t(isCapeswap ? 'sourceCapeswap' : 'sourceOwner');

  const gainText = gain
    ? t(gain.amount > 0 ? 'gain' : gain.amount < 0 ? 'loss' : 'even', {
        amount: formatValueAmount(intl, Math.abs(gain.amount), { display }).text,
        percent: gain.percent == null ? '' : ` (${Math.abs(gain.percent)}%)`,
      })
    : null;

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
        {value ? (
          <div className={css.valueRow}>
            <ValueText amount={value.amount} display={display} className={css.value} />
            {trend ? (
              <TrendText trend={trend} />
            ) : (
              <span className={css.source}>{sourceLabel}</span>
            )}
          </div>
        ) : isOwner ? (
          <div className={css.valueRow}>
            <button type="button" className={css.linkButton} onClick={() => onEditValue(item)}>
              {t('addValue')}
            </button>
          </div>
        ) : null}
        {isOwner && isCapeswap ? (
          <p className={css.meta}>
            {trend ? `${t('sourceCapeswap')} · ` : ''}
            {capeswapSourceText(intl, value)}
          </p>
        ) : null}
        {showSuggestion ? (
          <div className={css.suggestion}>
            <p className={css.suggestionText}>
              {t('suggestion', {
                amount: formatValueAmount(intl, suggestion.amount, { display }).text,
              })}
              <span className={css.suggestionSource}>{capeswapSourceText(intl, suggestion)}</span>
            </p>
            <button
              type="button"
              className={css.linkButton}
              onClick={() => onUseValue(item)}
              disabled={valueInProgress}
            >
              {t('useValue')}
            </button>
          </div>
        ) : null}
        {paid ? (
          <p className={css.meta}>
            {intl.formatMessage(
              { id: 'HeroDrop.profile.collection.paid' },
              { amount: formatValueAmount(intl, paid.amount, { display }).text }
            )}
            {gainText ? (
              <>
                {' · '}
                <span
                  className={
                    gain.amount > 0 ? css.gainUp : gain.amount < 0 ? css.gainDown : css.gainFlat
                  }
                >
                  {gainText}
                </span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      {view.canEditCollection ? (
        <div className={css.ownerActions}>
          <button type="button" className={css.quietPill} onClick={() => onEditValue(item)}>
            {t('editValue')}
          </button>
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
