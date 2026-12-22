import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { displayPrice } from '../../util/configHelpers';
import { formatMoney, formatMoneyShort } from '../../util/currency';
import { getPromo, promoPriceInCents } from '../../util/heroDropPromo';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';
import { PRICE_MARK } from '../../util/displayCurrency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { ensureUser } from '../../util/data';
import { formatSellerName } from '../../util/heroDropListing';
import { isTrustedSeller } from '../../util/heroDropBadges';
import { needsReviewsForRating, sellerRatingOf } from '../../util/capeswapSellerStats';
import {
  areStarsRetired,
  isSellerCardOn,
  savedSellerTrustOf,
} from '../../util/capeswapSellerTrust';
import {
  GuaranteeNote,
  MemberSince,
  SellerBadgeRow,
  SellerNumbers,
} from '../../components/CapeSwapSellerTrust/SellerTrust';
import { getPolicyLinkProps, POLICY_RETURNS } from '../../util/heroDropPolicy';
import {
  GOLD_ANCHOR,
  getGoldPercents,
  getGoldSavingInCents,
  isGoldMember,
  showsGoldItemNote,
} from '../../util/heroDropGold';
import { getPremiumPagePath, isPremiumOn } from '../../util/heroDropPremium';
import { useBuyingClosed } from '../../util/capeswapLaunchMode';
import { richText } from '../../util/richText';
import { stringify } from '../../util/urlHelpers';

import { Avatar, NamedLink, StickerTag, UserBadges, UserDisplayName } from '../../components';
import RankFrame from '../../components/CapeSwapRank/RankFrame';
import { FollowButton } from '../../components/CapeSwapFollow/FollowButton';
import { PackingBadge } from '../../components/CapeSwapFirsts/PackingScore';
import GrandOpeningTermsLink from '../../components/GrandOpeningTermsLink/GrandOpeningTermsLink';

import { useFeature22 } from '../../util/capeswapFeatures22';
import { runningSaleOf, sellerFeePercentOf } from '../../util/capeswapDeals';
import moneySettings from '../../config/configMoney';
// CapeSwap trust rebuild (1-3): the total from the server's price lines, and their list
import trust from '../../config/configCapeSwapTrust';
import { PURCHASE_PROCESS_NAME } from '../../transactions/transaction';
import EstimatedCustomerBreakdownMaybe from '../../components/OrderPanel/EstimatedCustomerBreakdownMaybe';
import css from './ItemPage.module.css';

const { Money } = sdkTypes;

const MIN_LENGTH_FOR_LONG_WORDS = 20;

/**
 * HeroDrop: the pieces of the item page (the listing page's carousel layout).
 * See reference/item.html and DESIGN.md.
 */

/**
 * The breadcrumb line: Home / category / universe / title.
 * Each step before the title links to the search it stands for.
 *
 * @component
 * @param {Object} props
 * @param {Array<{ id: string, name: string, search: Object }>?} props.categoryPath from getListingCategoryPath()
 * @param {{ label: string, search: Object }?} props.universe the listing's universe and its search
 * @param {ReactNode} props.title the listing's title
 * @returns {JSX.Element} the breadcrumb
 */
export const ItemBreadcrumb = props => {
  const intl = useIntl();
  const { categoryPath = [], universe, title } = props;

  return (
    <nav
      className={css.breadcrumb}
      aria-label={intl.formatMessage({ id: 'HeroDrop.browse.breadcrumbLabel' })}
    >
      <ol className={css.crumbs}>
        <li className={css.crumb}>
          <NamedLink name="LandingPage" className={css.crumbLink}>
            <FormattedMessage id="HeroDrop.browse.home" />
          </NamedLink>
        </li>
        {categoryPath.map(category => (
          <li key={category.id} className={css.crumb}>
            <NamedLink
              name="SearchPage"
              to={{ search: `?${stringify(category.search)}` }}
              className={css.crumbLink}
            >
              {category.name}
            </NamedLink>
          </li>
        ))}
        {universe ? (
          <li className={css.crumb}>
            <NamedLink
              name="SearchPage"
              to={{ search: `?${stringify(universe.search)}` }}
              className={css.crumbLink}
            >
              {universe.label}
            </NamedLink>
          </li>
        ) : null}
        <li className={classNames(css.crumb, css.crumbCurrent)} aria-current="page">
          {title}
        </li>
      </ol>
    </nav>
  );
};

/**
 * The row of chips above the title: universe (red), category, and condition or grade.
 *
 * @component
 * @param {Object} props
 * @param {Array<{ key: string, label: string, isRed: boolean? }>} props.chips
 * @returns {JSX.Element|null} the chips, or nothing when there are none
 */
export const ItemChips = props => {
  const { chips = [] } = props;
  return chips.length > 0 ? (
    <ul className={css.chips}>
      {chips.map(chip => (
        <li key={chip.key} className={classNames(css.chip, { [css.chipRed]: chip.isRed })}>
          {chip.label}
        </li>
      ))}
    </ul>
  ) : null;
};

/**
 * HeroDrop Gold: the sentence under the price of an expensive item, "Gold members get 3% off
 * this item and save $150.", with a link to the membership page.
 *
 * It shows only while Gold is switched on (config/configHeroDropGold.js) and only from the
 * price set there ($1,000). The saving is the Gold percent of the item price (never more than
 * CapeSwap's fee on it), worked out with the same math the server uses. It is a sentence and a
 * link: it does not change what anyone pays. A Gold member sees "Your Gold price" instead.
 *
 * The link opens the Gold card on the membership page. A visitor who is signed out goes to
 * the create account page first and is sent on to the Gold card from there. While the
 * membership page does not exist (Premium switched off), the sentence shows without a link.
 *
 * The server draws every page as signed out, and the browser's first draw has to be the same
 * as the server's, or React throws the server's page away and draws it again (errors 418 and
 * 423 in the browser console). So everyone first gets the signed-out link, and a signed-in
 * visitor's link takes its place once the page is running in the browser.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the listing's price (Money)
 * @param {boolean?} props.isAuthenticated true when the visitor is signed in
 * @returns {JSX.Element|null} the note, or nothing
 */
export const ItemGoldNote = props => {
  const intl = useIntl();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const { price, isAuthenticated } = props;
  const buyingClosed = useBuyingClosed();

  // Gold's numbers are in US dollars
  if (!price || price.currency !== 'USD' || !showsGoldItemNote(price.amount)) {
    return null;
  }

  const saving = new Money(getGoldSavingInCents(price.amount), price.currency);
  const hasMembershipPage = isPremiumOn();
  // Signed in, as far as this draw may know: only after the page has loaded (see above)
  const isSignedIn = mounted && isAuthenticated;
  // While buying is closed nobody can join Gold yet, so a visitor is not asked to sign up for it
  const link = !hasMembershipPage ? null : isSignedIn || buyingClosed ? (
    <NamedLink name="PremiumPage" to={{ hash: `#${GOLD_ANCHOR}` }} className={css.goldNoteLink}>
      <FormattedMessage id="HeroDrop.gold.item.link" />
    </NamedLink>
  ) : (
    // The create account page sends the visitor on to the Gold card afterwards
    <NamedLink
      name="SignupPage"
      to={{ state: { from: `${getPremiumPagePath()}#${GOLD_ANCHOR}` } }}
      className={css.goldNoteLink}
    >
      <FormattedMessage id="HeroDrop.gold.item.linkSignedOut" />
    </NamedLink>
  );

  return (
    <p className={css.goldNote}>
      {/* The sentence itself starts with "Gold", so the sticker is only decoration */}
      <StickerTag className={css.goldNoteTag} tilted={false}>
        <span aria-hidden="true">
          <FormattedMessage id="HeroDrop.gold.badge" />
        </span>
      </StickerTag>
      <span className={css.goldNoteText}>
        <FormattedMessage
          id="HeroDrop.gold.item.note"
          values={{
            percent: getGoldPercents().gold,
            saving: (
              <strong className={css.goldNoteSaving}>{formatMoneyShort(intl, saving)}</strong>
            ),
          }}
        />
        {link ? <> {link}</> : null}
      </span>
    </p>
  );
};

/**
 * CapeSwap money: an amount for the small lines under the price. When the visitor picked another
 * currency it is an estimate in it, marked "approx.", like the large price.
 */
const useSmallPrice = intl => {
  const formatEstimate = useEstimateFormatter(intl);
  return money => {
    const estimate = formatEstimate(money);
    return estimate
      ? intl.formatMessage({ id: 'HeroDrop.currency.about' }, { price: estimate })
      : formatMoney(intl, money);
  };
};

/**
 * CapeSwap money: the line under the price, "All fees included · + $8.00 shipping" (or
 * "Free shipping"). Buyers pay no CapeSwap fee, so the price is the full price of the item.
 * Without shipping (pickup only) the line names no shipping.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.price the listing's price (Money)
 * @param {Object?} props.publicData the listing's public data
 * @returns {JSX.Element}
 */
export const ItemPriceFacts = props => {
  const intl = useIntl();
  const smallPrice = useSmallPrice(intl);
  const { price, publicData } = props;
  const shippingInCents = publicData?.shippingPriceInSubunitsOneItem;
  const hasShipping = !!publicData?.shippingEnabled && typeof shippingInCents === 'number';

  const shipping = !hasShipping ? null : shippingInCents > 0 ? (
    <FormattedMessage
      id="HeroDrop.money.item.shipping"
      values={{ price: smallPrice(new Money(shippingInCents, price.currency)) }}
    />
  ) : (
    <FormattedMessage id="HeroDrop.money.item.freeShipping" />
  );

  return (
    <span className={css.priceFacts} {...PRICE_MARK}>
      <span className={css.priceFact}>
        <FormattedMessage id="HeroDrop.money.item.allFeesIncluded" />
      </span>
      {shipping ? <span className={css.priceFact}>{shipping}</span> : null}
    </span>
  );
};

// CapeSwap trust rebuild (1-3)
export const isTotalLineOn = () => trust.switches?.totalLine === true;
const BUYER_FEE_LINE = 'line-item/customer-commission';
const SHIPPING_LINE = 'line-item/shipping-fee';

/**
 * What the buyer pays, from the server's price lines: the sum of the buyer's lines.
 *
 * @param {Array<Object>?} lineItems from the server (the same code as checkout)
 * @param {string} currency the listing's currency
 * @returns {Object|null} { total (Money), hasShipping, hasBuyerFee }, or null without lines
 */
export const totalFromLineItems = (lineItems, currency) => {
  const buyerLines = (Array.isArray(lineItems) ? lineItems : []).filter(
    line => line?.includeFor?.includes('customer') && !line.reversal
  );
  const sameCurrency = buyerLines.every(line => line.lineTotal?.currency === currency);
  if (buyerLines.length === 0 || !sameCurrency) {
    return null;
  }
  const cents = buyerLines.reduce((sum, line) => sum + line.lineTotal.amount, 0);
  return {
    total: new Money(cents, currency),
    hasShipping: buyerLines.some(line => line.code === SHIPPING_LINE),
    hasBuyerFee: buyerLines.some(
      line => line.code === BUYER_FEE_LINE && line.lineTotal.amount !== 0
    ),
  };
};

/**
 * CapeSwap trust rebuild (1-3): under the price, "$5,050.00 total with shipping · All fees
 * included" and "See price breakdown", which opens the line-by-line list (closed at first).
 *
 * The total and the list come from the server's price lines, the same code checkout uses. Until
 * they are there (they are asked for in the browser, and never for the seller's own listing)
 * the line under the price is the plain "All fees included · + $8.00 shipping".
 * "All fees included" shows only while the lines have no buyer fee.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.price the listing's price (Money)
 * @param {Object?} props.publicData the listing's public data
 * @param {Array<Object>?} props.lineItems the server's price lines
 * @param {boolean} props.lineItemsReady false while they load or after an error
 * @param {string?} props.marketplaceName
 * @returns {JSX.Element}
 */
export const ItemTotalLine = props => {
  const intl = useIntl();
  const smallPrice = useSmallPrice(intl);
  const [open, setOpen] = useState(false);
  const { price, publicData, lineItems, lineItemsReady, marketplaceName } = props;
  const sum = lineItemsReady ? totalFromLineItems(lineItems, price.currency) : null;
  if (!sum) {
    return <ItemPriceFacts price={price} publicData={publicData} />;
  }
  const listId = 'capeswapPriceBreakdown';
  return (
    <>
      <span className={css.priceFacts} {...PRICE_MARK}>
        <span className={css.priceFact}>
          <FormattedMessage
            id={sum.hasShipping ? 'HeroDrop.priceTotal.withShipping' : 'HeroDrop.priceTotal.total'}
            values={{ total: <strong className={css.totalAmount}>{smallPrice(sum.total)}</strong> }}
          />
        </span>
        {sum.hasBuyerFee ? null : (
          <span className={css.priceFact}>
            <FormattedMessage id="HeroDrop.money.item.allFeesIncluded" />
          </span>
        )}
      </span>
      <button
        type="button"
        className={css.breakdownToggle}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(current => !current)}
      >
        <FormattedMessage id={open ? 'HeroDrop.priceTotal.hide' : 'HeroDrop.priceTotal.see'} />
      </button>
      <div id={listId} className={css.breakdownBox} hidden={!open}>
        {open ? (
          <EstimatedCustomerBreakdownMaybe
            lineItems={lineItems}
            currency={price.currency}
            marketplaceName={marketplaceName}
            processName={PURCHASE_PROCESS_NAME}
          />
        ) : null}
      </div>
    </>
  );
};

/**
 * The price block: the "Buy Now price" label, the price, and the promo note while the
 * grand opening offer is on. The note says what the item costs with the code, for example
 * "$135.00 with code GRANDOPENING on your first order". That price is worked out with the
 * same math the server uses at checkout (the offer's percent off the item, up to its cap,
 * never more than CapeSwap's fee). Shipping is not part of it.
 *
 * Under the price: "All fees included" and the shipping. A signed-in Gold member also sees
 * "Your Gold price: $101.85". That line waits until the page is running in the browser,
 * because the server draws the page without knowing who is looking.
 *
 * It follows the order panel's own rule for when a price shows. A price in another currency than
 * the marketplace's is not shown here: the order panel explains that case.
 *
 * HeroDrop display currency: when the visitor picked another currency, the large price is an
 * estimate in it, marked "approx.", and the real price is written under it
 * ("$150 USD at checkout"). The promo note keeps its real US dollar price.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.price the listing's price (Money)
 * @param {Object?} props.publicData the listing's public data
 * @param {Array<Object>} props.validListingTypes config.listing.listingTypes
 * @param {string} props.marketplaceCurrency config.currency
 * @param {boolean?} props.showPromoNote true when the grand opening promo is on
 * @param {boolean?} props.isAuthenticated true when the visitor is signed in (HeroDrop Gold's
 *   sentence links a signed-out visitor to the create account page)
 * @param {Object?} props.currentUser the signed-in user, for "Your Gold price"
 * @param {Array<Object>?} props.lineItems CapeSwap trust rebuild (1-3): the server's price
 *   lines for the total under the price
 * @param {boolean?} props.lineItemsReady the lines are loaded without an error
 * @param {string?} props.marketplaceName
 * @param {boolean?} props.isSold user friction #22: sold or closed, so no discount or Gold lines
 * @returns {JSX.Element|null} the price block
 */
export const ItemPrice = props => {
  const intl = useIntl();
  // HeroDrop display currency: gives an estimate when the visitor picked another currency
  const formatEstimate = useEstimateFormatter(intl);
  const smallPrice = useSmallPrice(intl);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const shopSalesOn = useFeature22('shopSales');
  const invitesOn = useFeature22('sellerInvites');
  const {
    author,
    price,
    publicData,
    validListingTypes = [],
    marketplaceCurrency,
    showPromoNote,
    isAuthenticated,
    currentUser,
    lineItems,
    lineItemsReady,
    marketplaceName,
    isSold = false,
  } = props;

  const listingTypeConfig = validListingTypes.find(
    conf => conf.listingType === publicData?.listingType
  );
  const hasSeveralPrices =
    !!publicData?.priceVariationsEnabled && publicData?.priceVariants?.length > 1;
  const isMarketplaceCurrency = price?.currency === marketplaceCurrency;

  if (!displayPrice(listingTypeConfig) || !price || hasSeveralPrices || !isMarketplaceCurrency) {
    return null;
  }

  // CapeSwap Shop sales (22 features, 14): with a running sale, the big price is the sale
  // price and the listing's own price is crossed out under it. One discount per order, so the
  // Gold and promo lines stay only when they would save more than the sale.
  const sale = shopSalesOn ? runningSaleOf({ attributes: { price, publicData } }) : null;
  const shownPrice = sale ? new Money(sale.priceCents, price.currency) : price;
  const saleSaving = sale ? price.amount - sale.priceCents : 0;

  const estimate = formatEstimate(shownPrice);
  // User friction Q6: the code never takes off more than CapeSwap's fee on the order, and an
  // invited seller's fee can be lower (5%), so work it out with this seller's fee, as checkout does
  const promoPrice = showPromoNote
    ? promoPriceInCents(price.amount, undefined, {
        ...moneySettings,
        sellerFeePercent: sellerFeePercentOf(author, invitesOn),
      })
    : price.amount;
  // No note when the code would take nothing off
  // User friction #22: a sold item can't be bought, so no line about buying it for less
  const hasPromoPrice =
    !isSold && showPromoNote && promoPrice < price.amount && price.amount - promoPrice > saleSaving;

  // CapeSwap Gold: the member's own price, only in the browser and only for a member
  const isGold =
    mounted && isAuthenticated && price.currency === 'USD' && isGoldMember(currentUser);
  const goldSavingOnPrice = isGold ? getGoldSavingInCents(price.amount) : 0;
  const goldSaving = !isSold && goldSavingOnPrice > saleSaving ? goldSavingOnPrice : 0;

  return (
    <div className={css.priceBlock} {...PRICE_MARK}>
      <span className={css.priceLabel}>
        <FormattedMessage id="HeroDrop.item.buyNowLabel" />
      </span>
      {estimate ? (
        <>
          <span className={classNames(css.price, css.priceEstimate)}>
            <FormattedMessage
              id="HeroDrop.currency.about"
              values={{ price: <span translate="no">{estimate}</span> }}
            />
          </span>
          {/* The real price, always in the marketplace's own currency */}
          <span className={css.realPrice}>
            <FormattedMessage
              id="HeroDrop.currency.realPrice"
              values={{
                price: <span translate="no">{formatMoneyShort(intl, shownPrice)}</span>,
                currency: price.currency,
              }}
            />
          </span>
        </>
      ) : (
        <span className={css.price} translate="no">
          {formatMoneyShort(intl, shownPrice)}
        </span>
      )}
      {sale ? (
        <span className={css.saleLine}>
          <span className={css.saleTag}>
            <FormattedMessage id="HeroDrop.sale.percentOff" values={{ percent: sale.percent }} />
          </span>{' '}
          <FormattedMessage
            id="HeroDrop.sale.was"
            values={{ price: <s>{formatEstimate(price) || formatMoneyShort(intl, price)}</s> }}
          />{' '}
          <FormattedMessage
            id="HeroDrop.sale.ends"
            values={{
              date: intl.formatDate(new Date(`${sale.endsAt}T12:00:00Z`), {
                month: 'short',
                day: 'numeric',
                timeZone: 'UTC',
              }),
            }}
          />
        </span>
      ) : null}
      {isTotalLineOn() ? (
        <ItemTotalLine
          price={price}
          publicData={publicData}
          lineItems={lineItems}
          lineItemsReady={lineItemsReady}
          marketplaceName={marketplaceName}
        />
      ) : (
        <ItemPriceFacts price={price} publicData={publicData} />
      )}
      {goldSaving > 0 ? (
        <span className={css.goldPrice}>
          <FormattedMessage
            id="HeroDrop.money.item.goldPrice"
            values={{
              price: (
                <strong className={css.goldPriceAmount}>
                  {smallPrice(new Money(price.amount - goldSaving, price.currency))}
                </strong>
              ),
            }}
          />
        </span>
      ) : null}
      {hasPromoPrice ? (
        <span className={css.promoNote}>
          <FormattedMessage
            id="HeroDrop.promo.item.withCode"
            values={{
              price: (
                <strong className={css.promoPrice}>
                  {formatMoney(intl, new Money(promoPrice, price.currency))}
                </strong>
              ),
              code: getPromo().code,
            }}
          />{' '}
          <GrandOpeningTermsLink />
        </span>
      ) : null}
      {/* HeroDrop Gold: nothing while Gold is switched off, the item costs less than $1,000
          or the visitor is a Gold member already (they see their Gold price above) */}
      {isGold || sale || isSold ? null : (
        <ItemGoldNote price={price} isAuthenticated={isAuthenticated} />
      )}
    </div>
  );
};

const IconGuarantee = () => (
  <svg
    className={css.tileIcon}
    width="32"
    height="32"
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" className={css.tileIconFill} />
    <polyline points="8,12.5 11,15.5 16.5,9.5" />
  </svg>
);

const IconChat = () => (
  <svg
    className={css.tileIcon}
    width="32"
    height="32"
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="5" y="11" width="14" height="9" rx="2.5" className={css.tileIconFill} />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export const TILE_GUARANTEE = 'guarantee';
export const TILE_CHAT = 'chat';

/**
 * A gray info tile with a small drawing in front of its text.
 *
 * @component
 * @param {Object} props
 * @param {'guarantee'|'chat'} props.icon which drawing to show
 * @param {ReactNode} props.children the tile's text
 * @returns {JSX.Element} the tile
 */
export const ItemInfoTile = props => {
  const { icon, children } = props;
  return (
    <div className={css.infoTile}>
      {icon === TILE_CHAT ? <IconChat /> : <IconGuarantee />}
      <p className={css.infoTileText}>{children}</p>
    </div>
  );
};

/**
 * The words of the guarantee tile.
 *
 * While the policy links are switched on (config/configHeroDropPolicy.js), "Covered by the
 * HeroDrop Guarantee" opens the Returns and refunds page. Until then the tile keeps its plain
 * sentence, so no link ever opens a page that is not there.
 *
 * @component
 * @returns {JSX.Element} the sentence
 */
export const ItemGuaranteeText = () => {
  const linkProps = getPolicyLinkProps(POLICY_RETURNS);
  return linkProps ? (
    <FormattedMessage
      id="HeroDrop.item.guaranteeLinked"
      values={{
        link: chunks => (
          <NamedLink {...linkProps} className={css.guaranteeLink}>
            {chunks}
          </NamedLink>
        ),
      }}
    />
  ) : (
    <FormattedMessage
      id="HeroDrop.item.guarantee"
      values={{ b: chunks => <strong>{chunks}</strong> }}
    />
  );
};

/**
 * The seller card: the seller's picture, their name with their badges, and a "View shop" pill
 * to their profile page.
 * There is no way to contact the seller here: chat opens after a purchase.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.author the listing's author (API user entity)
 * @returns {JSX.Element|null} the seller card
 */
/**
 * CapeSwap: the seller's rating, "★ 4.9 (38 ratings)". The site's seller stats job keeps it in
 * the seller's profile; until it has run for a seller, it is worked out from their public
 * reviews. Null while those are loading, so "No ratings yet" never shows by mistake.
 */
const REVIEWS_FOR_RATING = 100;
export const useSellerRating = author => {
  const dispatch = useDispatch();
  const authorId = author?.id;
  // With stars retired (trust rebuild 3-1) the reviews aren't needed for a star average
  const needsReviews = !areStarsRetired() && !!authorId && needsReviewsForRating(author);
  const [reviews, setReviews] = useState(null);

  useEffect(() => {
    if (!needsReviews) {
      return undefined;
    }
    let active = true;
    dispatch((d, getState, sdk) =>
      Promise.resolve().then(() =>
        sdk.reviews.query({
          subject_id: authorId,
          type: 'ofProvider',
          state: 'public',
          perPage: REVIEWS_FOR_RATING,
        })
      )
    )
      .then(response => {
        if (active) {
          setReviews(response?.data?.data || []);
        }
      })
      .catch(() => {
        if (active) {
          setReviews([]);
        }
      });
    return () => {
      active = false;
    };
  }, [needsReviews, authorId?.uuid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!authorId || (needsReviews && reviews === null)) {
    return { loaded: false, rating: null };
  }
  return { loaded: true, rating: sellerRatingOf(author, reviews || []) };
};

export const ItemSellerCard = props => {
  const intl = useIntl();
  const { author } = props;
  const user = ensureUser(author);
  const { loaded: ratingLoaded, rating } = useSellerRating(author);
  // Trust rebuild 3-1 (decision 8): "96% positive" from the server job in place of stars
  const starsRetired = areStarsRetired();
  const savedTrust = savedSellerTrustOf(author);
  const positive = starsRetired ? savedTrust?.positivePercent : null;
  // Trust rebuild 1-5: member since, the badge row and the four numbers, only from what the
  // server job saved, so the card shows the same values as the seller's profile
  const cardOn = isSellerCardOn();

  if (!author) {
    return null;
  }

  const { banned, deleted, profile } = user.attributes || {};
  const hasProfilePage = !!user.id && !banned && !deleted;
  const sellerName = formatSellerName(profile?.displayName);
  const profileLinkProps = hasProfilePage
    ? { name: 'ProfilePage', params: { id: user.id.uuid } }
    : null;

  return (
    <div className={css.sellerCard}>
      {/* The name next to the picture is the link, so the picture itself is not a second one */}
      {/* Trust rebuild 6-3: a Hero or Legend frame around the photo */}
      <RankFrame user={author} size="small">
        <Avatar className={css.sellerAvatar} user={author} renderSizes="56px" disableProfileLink />
      </RankFrame>
      <div className={css.sellerInfo}>
        <div className={css.sellerNameRow}>
          {profileLinkProps && sellerName ? (
            <NamedLink className={css.sellerName} translate="no" {...profileLinkProps}>
              {sellerName}
            </NamedLink>
          ) : (
            <UserDisplayName rootClassName={css.sellerNamePlain} user={user} intl={intl} />
          )}
          {/* The Trusted Seller badge and the PREMIUM sticker, when the seller has them */}
          <UserBadges user={author} size="item" />
          {/* Follow a seller (FOLLOW_SELLERS): next to the seller's name */}
          {hasProfilePage ? (
            <FollowButton
              className={css.sellerFollow}
              sellerId={user.id.uuid}
              sellerName={sellerName}
              small
            />
          ) : null}
        </div>
        {isTrustedSeller(author) ? (
          <span className={css.sellerStatus}>
            <FormattedMessage id="HeroDrop.badge.trustedSeller" />
          </span>
        ) : null}
        {cardOn ? <MemberSince user={author} className={css.sellerSince} /> : null}
        {/* CapeSwap Packing Score (15): "Packs like a pro · 4.9", from 3 ratings */}
        <PackingBadge user={author} />
        {/* CapeSwap: the seller's rating, or "No ratings yet". With the 1-5 card, the
            % positive is one of the four numbers below. */}
        {cardOn && savedTrust ? null : starsRetired ? (
          positive != null ? (
            <span className={css.sellerRating}>
              <FormattedMessage
                id="HeroDrop.profile.stats.positive"
                values={{ percent: positive }}
              />
            </span>
          ) : null
        ) : ratingLoaded ? (
          <span className={css.sellerRating}>
            {rating ? (
              <FormattedMessage
                id="HeroDrop.profile.stats.rating"
                values={{ average: rating.average.toFixed(1), count: rating.count }}
              />
            ) : (
              <FormattedMessage id="HeroDrop.profile.reviews.none" />
            )}
          </span>
        ) : null}
      </div>
      {profileLinkProps ? (
        <NamedLink className={css.viewShop} {...profileLinkProps}>
          <FormattedMessage id="HeroDrop.item.viewShop" />
        </NamedLink>
      ) : null}
      {cardOn ? (
        <div className={css.sellerTrust}>
          {savedTrust ? (
            <>
              <SellerBadgeRow user={author} />
              <SellerNumbers user={author} className={css.sellerNumbers} />
            </>
          ) : (
            // Nothing saved for this seller yet: no badges or numbers to show, only the
            // Guarantee, which covers every order
            <GuaranteeNote />
          )}
        </div>
      ) : null}
    </div>
  );
};

/**
 * The "Item details" card: the seller's description, and the listing's Console fields
 * as a two-column list.
 *
 * @component
 * @param {Object} props
 * @param {ReactNode} props.heading the card's title
 * @param {string?} props.description the listing's description
 * @param {Array<{ key: string, label: string, value: any }>?} props.details
 * @returns {JSX.Element|null} the card, or nothing when there is neither a description nor a detail
 */
export const ItemDetails = props => {
  const { heading, description, details = [] } = props;
  const hasDescription = typeof description === 'string' && description.trim().length > 0;

  if (!hasDescription && details.length === 0) {
    return null;
  }

  return (
    <section className={css.detailsCard}>
      <h2 className={css.detailsTitle}>{heading}</h2>
      <div className={css.detailsBody}>
        {hasDescription ? (
          <p className={css.description}>
            {richText(description, {
              linkify: true,
              longWordMinLength: MIN_LENGTH_FOR_LONG_WORDS,
              longWordClass: css.longWord,
              breakChars: '/',
            })}
          </p>
        ) : null}
        {details.length > 0 ? (
          <dl className={css.detailsList}>
            {details.map(detail => (
              <React.Fragment key={detail.key}>
                <dt className={css.detailLabel}>{detail.label}</dt>
                <dd className={css.detailValue}>{richText(detail.value, { linkify: true })}</dd>
              </React.Fragment>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
};
