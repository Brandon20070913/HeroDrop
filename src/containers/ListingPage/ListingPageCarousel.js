import React, { useState, useEffect } from 'react';
import { useCallback } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import classNames from 'classnames';

// Utils
import { FormattedMessage } from '../../util/reactIntl';
import {
  LISTING_STATE_CLOSED,
  LISTING_STATE_DRAFT,
  LISTING_STATE_PENDING_APPROVAL,
  LISTING_STATE_PUBLISHED,
  propTypes,
} from '../../util/types';
import { OFFER, REQUEST } from '../../transactions/transaction';
import {
  LISTING_FIELD_CONDITION,
  LISTING_FIELD_GRADE,
  LISTING_FIELD_UNIVERSE,
  getListingCategoryPath,
  getListingFieldLabel,
  getListingFieldSearch,
  isNewListing,
} from '../../util/heroDropListing';
import { isGrandOpeningPromoOn } from '../../util/heroDropPromo';

// Global ducks (for Redux actions and thunks)
import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { manageDisableScrolling, isScrollingDisabled } from '../../ducks/ui.duck';
import { initializeCardPaymentData } from '../../ducks/stripe.duck.js';

// Shared components
import {
  ArrivalEstimate,
  BoostTrust,
  AddToCartButton,
  PaymentIcons,
  FavoriteButton,
  Page,
  NamedLink,
  OrderPanel,
  LayoutSingleColumn,
  NamedRedirect,
} from '../../components';

// Related components and modules
import TopbarContainer from '../TopbarContainer/TopbarContainer';
import FooterContainer from '../FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';
import { isCollectionItem } from '../../util/capeswapCollection';
import { TAB_COLLECTION, TAB_QUERY_PARAM } from '../../util/capeswapProfileView';

import { sendInquiry, fetchTimeSlots, fetchTransactionLineItems } from './ListingPage.duck';

import {
  LoadingPage,
  ErrorPage,
  BlockedListingPage,
  handleNavigateToMakeOfferPage,
  handleNavigateToRequestQuotePage,
  handleSubmit,
  priceForSchemaMaybe,
  getDerivedRenderData,
} from './ListingPage.shared';
import Notifications from './Notifications/Notifications';
import SectionReviews from './SectionReviews';
import SectionMapMaybe from './SectionMapMaybe';
import SectionGallery from './SectionGallery';
import CustomListingFields, { getListingDetails } from './CustomListingFields';
import ListingPageAccessWrapper from './ListingPageAccessWrapper';
// HeroDrop: the pieces and the look of the item page
import {
  ItemBreadcrumb,
  ItemChips,
  ItemDetails,
  ItemInfoTile,
  ItemPrice,
  ItemSellerCard,
  TILE_CHAT,
} from './ItemParts';

import css from './ListingPage.module.css';
import ListingReportLinks from './ListingReportLinks';
import { useBlockLists } from '../../util/capeswapSafety';
import { useFeature22 } from '../../util/capeswapFeatures22';
import itemCss from './ItemPage.module.css';
// CapeSwap AI: "Ask about this item". Imported after the page's own styles, the same order as
// in the style guide, so the build doesn't warn about the order of style files.
import { glanceFacts } from '../../util/capeswapAtAGlanceCore';
import GuaranteeBadge from './GuaranteeBadge/GuaranteeBadge';
// CapeSwap sealed item protection: "Factory sealed: Yes/No", the video rule, trusted buyers
import SealedListingNote from '../../components/CapeSwapSealed/SealedListingNote';
import { FactTagsDetails, TrustChips, TrustDetails } from './TrustChips/TrustChips';
import AskThisItem, { AskJumpButton } from './AskThisItem/AskThisItem';
import ListingQuestions from '../../components/CapeSwapQuestions/ListingQuestions';
import { useAiFeatures } from '../../util/capeswapAi';
import ItemFacts from './CapeSwapItemFacts/ItemFacts';
import AtAGlance from './CapeSwapItemFacts/AtAGlance';
import ClosestMatches, { ClosestMatchesLink } from './CapeSwapClosestMatches/ClosestMatches';
import { soldOrClosed } from '../../util/capeswapClosestMatches';
import TranslateListing from './CapeSwapTranslate/TranslateListing';
import OwnListingTools from './CapeSwapItemFacts/OwnListingTools';
import PhotoProofBadge from '../../components/CapeSwapPhotoProof/PhotoProofBadge';
import useRememberViewed from './useRememberViewed';
import useCountListingView from './useCountListingView';
import { useTrackListingViewed } from '../../util/capeswapAnalytics';
import { withoutFirstsFields } from '../../util/capeswapFirstsFields';
import { withoutOlderShipsField } from '../../components/CapeSwapShipsTo/ShipsToField';
import ShipsToNote from '../../components/CapeSwapShipsTo/ShipsToNote';
import ShareKit from '../../components/CapeSwapShareKit/ShareKit';
import SharePreviewTags from '../../components/CapeSwapShareKit/SharePreviewTags';
import { sharePhotoUrlOf, sharePriceText } from '../../util/capeswapShareKit';
import RetailCheck from '../../components/CapeSwapFirsts/RetailCheck';
import CareBadges from '../../components/CapeSwapFirsts/CareBadges';
import InHandPromise from '../../components/CapeSwapFirsts/InHandPromise';
import DeliveryHeadsUp from '../../components/CapeSwapFirsts/DeliveryHeadsUp';
import BoxConditionMap, { BoxFlawsSummary } from '../../components/CapeSwapFirsts/BoxConditionMap';
import StickerCheck from '../../components/CapeSwapFirsts/StickerCheck';
import BundleNote from '../../components/CapeSwapDeals/BundleNote';
import { PickupListingNote } from '../../components/CapeSwapPickup/PickupNotes';
import EditionLine from '../../components/CapeSwapFirsts/EditionLine';
import SerialLine from '../../components/CapeSwapAntiScam/SerialLine';
import { HistoryPanel } from '../../components/CapeSwapFirsts/CapeSwapHistory';
import { ListingRepairLink } from '../../components/CapeSwapFirsts/RepairLink';
import PhotoRequest from '../../components/CapeSwapFirsts/PhotoRequest';
import ReceiptOnFile from '../../components/CapeSwapFirsts/ReceiptOnFile';
import FamilyModeNotice, {
  useFamilyModeGate,
} from '../../components/CapeSwapFirsts/FamilyModeNotice';
import { gradedLabelOf, isTrustSwitchOn } from '../../util/capeswapGrades';
import ConditionCard, { CONDITION_CARD_KEYS } from './CapeSwapConditionCard/ConditionCard';
import InterestCounts from '../../components/CapeSwapInterest/InterestCounts';
import MoreItems from './CapeSwapMoreItems/MoreItems';
import RecentSalesLine from './CapeSwapRecentSales/RecentSalesLine';
import RecentSalesTable from './CapeSwapRecentSales/RecentSalesTable';
import { useRecentSales } from '../../util/capeswapRecentSales';
import { usePriceCheck, usePriceCheckOn } from '../../util/capeswapPriceCheck';
import { useHearts, useOffersOn } from '../../util/capeswapOffers';
import {
  MakeOffer,
  OffersNote,
  OffersOpenNote,
  SendHeartsOffer,
  useShowOffersOpen,
} from '../../components/CapeSwapOffers';
import { SoldAlert } from '../../components/CapeSwapAlerts';
import { runningSaleOf } from '../../util/capeswapDeals';
import PriceCheckSummary from './CapeSwapPriceCheck/PriceCheckSummary';
import PriceCheckDetails from './CapeSwapPriceCheck/PriceCheckDetails';
import { categoryHasBox } from '../../util/capeswapCondition';

const MIN_LENGTH_FOR_LONG_WORDS_IN_TITLE = 16;

// The first sentence of an info tile is bold, as in "HeroDrop Guarantee."
const boldText = chunks => <strong>{chunks}</strong>;

export const ListingPageComponent = props => {
  // CapeSwap AI: whether "Ask about this item" is on (fix #15 puts its button by the Buy button)
  const aiFeatures = useAiFeatures();
  const [mounted, setMounted] = useState(false);
  // CapeSwap Block (22 features, 5): listings are hidden between two people with a block
  const blockLists = useBlockLists();

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    isAuthenticated,
    currentUser,
    getListing,
    getOwnListing,
    intl,
    onManageDisableScrolling,
    params: rawParams,
    location,
    scrollingDisabled,
    showListingError,
    reviews = [],
    fetchReviewsError,
    // HeroDrop: no page shows a way to message a seller before a purchase, so the inquiry
    // ("Contact") parts of the template are not used on this page. They are picked out here
    // so they are not handed on to the order panel either.
    sendInquiryInProgress,
    sendInquiryError,
    onSendInquiry,
    inquiryModalOpenForListingId,
    history,
    callSetInitialValues,
    onInitializeCardPaymentData,
    config,
    routeConfiguration,
    showOwnListingsOnly,
    ...restOfProps
  } = props;

  const derivedData = getDerivedRenderData({
    rawParams,
    getListing,
    getOwnListing,
    showOwnListingsOnly,
    currentUser,
    config,
    intl,
    location,
    longWordMinLength: MIN_LENGTH_FOR_LONG_WORDS_IN_TITLE,
    longWordClassName: css.longWord,
    payoutDetailsWarningClassName: css.payoutDetailsWarning,
  });
  const searchSnippetsOn = useFeature22('searchSnippets');
  const shipsToOn = useFeature22('shipsTo');
  const shareKitOn = useFeature22('shareKit');
  // CapeSwap Price Check (Build 5): on only while the server setting PRICE_CHECK is "true"
  const priceCheckOn = usePriceCheckOn();
  // CapeSwap offers (Build 6): on only while the server setting OFFERS is "true"
  const offersOn = useOffersOn();
  const shopSalesOn = useFeature22('shopSales');
  const {
    richProductSchema,
    listingConfig,
    listingId,
    currentListing,
    listingSlug,
    params,
    listingPathParamType,
    listingTab,
    description,
    geolocation,
    price,
    title,
    publicData,
    metadata,
    richTitle,
    isOwnListing,
    showListingImage,
    showDescription,
    processType,
    ensuredAuthor,
    noPayoutDetailsSetWithOwnListing,
    payoutDetailsWarning,
    authorDisplayName,
    schemaTitle,
    facebookImages,
    twitterImages,
    schemaImages,
    productURL,
    availabilityMaybe,
    headTitle,
    headDescription,
    itemConditionMaybe,
    noIndexMaybe,
    hasInvalidListingData,
  } = derivedData;

  // CapeSwap Picked For You: the home page picks listings like the ones looked at here
  // The server never knows whose listing this is, so parts that only the seller (or only a
  // shopper) sees wait until the page has loaded. Otherwise the first browser draw differs from
  // the server's and React redraws the whole page.
  const isOwnAfterMount = mounted && isOwnListing;
  // "Offers open January 20" while buying is closed (Rival Radar fixes, round 1)
  const showOffersOpen = useShowOffersOpen(currentListing, isOwnAfterMount);
  // CapeSwap offers (Build 6): the seller's private price for Hearts (asked in the browser only)
  const hearts = useHearts(currentListing, { isOwnListing, isSignedIn: !!currentUser?.id });
  useRememberViewed(currentListing, isOwnListing);
  // CapeSwap listing stats (fix #33): one view for the seller's numbers
  useCountListingView(currentListing, isOwnListing);
  // CapeSwap (fix #46): the "Listing viewed" analytics event
  useTrackListingViewed(currentListing, isOwnListing);
  // CapeSwap Family Mode (10): a mature listing shows "Hidden by Family Mode" while it is on
  const familyGate = useFamilyModeGate(currentListing, isOwnListing);
  // CapeSwap trust rebuild (1-7): recent sales of the same item, asked after the page is drawn.
  // Not asked while Price Check is on: its panel takes the place of the line and the table.
  const recentSales = useRecentSales(priceCheckOn ? null : currentListing?.id?.uuid);
  // CapeSwap Price Check (Build 5): this listing's Price Check, asked after the page is drawn
  const priceCheck = usePriceCheck(currentListing?.id?.uuid);

  const topbar = <TopbarContainer />;

  if (showListingError && showListingError.status === 404) {
    // 404 listing not found
    return <NotFoundPage staticContext={props.staticContext} />;
  } else if (showListingError) {
    // Other error in fetching listing
    return <ErrorPage topbar={topbar} scrollingDisabled={scrollingDisabled} intl={intl} />;
  } else if (!currentListing.id) {
    // Still loading the listing
    return <LoadingPage topbar={topbar} scrollingDisabled={scrollingDisabled} intl={intl} />;
  }

  // CapeSwap: a collection item has no page of its own. It is shown in its owner's
  // Collection tab, where it can never be bought or messaged about.
  if (isCollectionItem(currentListing)) {
    const authorId = currentListing.author?.id?.uuid;
    return authorId ? (
      <NamedRedirect
        name="ProfilePage"
        params={{ id: authorId }}
        search={`?${TAB_QUERY_PARAM}=${TAB_COLLECTION}`}
      />
    ) : (
      <NotFoundPage staticContext={props.staticContext} />
    );
  }

  if (hasInvalidListingData) {
    // Listing should always contain listingType, transactionProcessAlias and unitType)
    return (
      <ErrorPage topbar={topbar} scrollingDisabled={scrollingDisabled} intl={intl} invalidListing />
    );
  }

  // CapeSwap Block (22 features, 5): this seller and the visitor have a block between them
  if (blockLists.hides(ensuredAuthor?.id?.uuid)) {
    return (
      <BlockedListingPage
        topbar={topbar}
        scrollingDisabled={scrollingDisabled}
        intl={intl}
        author={ensuredAuthor}
        blockedByVisitor={blockLists.blocked.includes(ensuredAuthor?.id?.uuid)}
      />
    );
  }
  const unitType = publicData.unitType;
  // CapeSwap (fix #21): the arrival estimate, for an item that ships and can still be bought.
  // The seller's business days to ship are the ones the "Good to know" box shows.
  const arrivalStock = currentListing.currentStock?.attributes?.quantity;
  const arrivalShipDays =
    currentListing.attributes?.state === LISTING_STATE_PUBLISHED &&
    (typeof arrivalStock !== 'number' || arrivalStock > 0)
      ? glanceFacts({
          publicData,
          price,
          authorPublicData: ensuredAuthor?.attributes?.profile?.publicData,
        }).ship?.days || null
      : null;
  const isNegotiation = processType === 'negotiation';

  const commonParams = { params, history, routes: routeConfiguration };

  // HeroDrop: what the breadcrumb, the chips and the "Item details" list show.
  // All of it is read from the listing's own Console fields and categories.
  // CapeSwap 20 Firsts: their fields have their own lines on the page (util/capeswapFirstsFields.js)
  // CapeSwap Ships to my country (22 features, 12): "Good to know" says where it ships
  const listingFields = withoutOlderShipsField(
    withoutFirstsFields(listingConfig.listingFields),
    shipsToOn
  );
  const categoryPath = getListingCategoryPath(config.categoryConfiguration, publicData);
  const category = categoryPath.length > 0 ? categoryPath[categoryPath.length - 1] : null;
  const universeLabel = getListingFieldLabel(listingFields, LISTING_FIELD_UNIVERSE, publicData);
  const universeSearch = getListingFieldSearch(listingFields, LISTING_FIELD_UNIVERSE, publicData);
  // The universe step of the breadcrumb searches inside the listing's category
  const universeCrumb =
    universeLabel && universeSearch
      ? { label: universeLabel, search: { ...(category?.search || {}), ...universeSearch } }
      : null;
  // CapeSwap trust rebuild (2-1): a graded item shows "CGC 9.8"
  const gradeLabel = isTrustSwitchOn('fiveGrades')
    ? gradedLabelOf(publicData, intl, listingConfig.listingFields)
    : getListingFieldLabel(listingFields, LISTING_FIELD_GRADE, publicData);
  const conditionLabel = getListingFieldLabel(listingFields, LISTING_FIELD_CONDITION, publicData);
  // When the listing has a grade, the grade is shown in place of the condition (as on the cards)
  const conditionOrGrade = gradeLabel || conditionLabel;
  // CapeSwap trust rebuild (1-2): the condition card under the title shows the condition, so
  // there is no condition chip, and the lists further down leave the condition out
  const conditionCardOn = isTrustSwitchOn('conditionCard');
  const chips = [
    universeLabel ? { key: 'universe', label: universeLabel, isRed: true } : null,
    category ? { key: 'category', label: category.name } : null,
    conditionOrGrade && !conditionCardOn ? { key: 'condition', label: conditionOrGrade } : null,
  ].filter(chip => !!chip);
  const detailFields = (conditionCardOn
    ? listingFields.filter(f => !CONDITION_CARD_KEYS.includes(f?.key))
    : listingFields
  ).filter(f => categoryHasBox(publicData) || f?.key !== 'box');

  const categoryDetailMaybe = category
    ? [
        {
          key: 'category',
          label: intl.formatMessage({ id: 'HeroDrop.item.categoryLabel' }),
          value: categoryPath.map(c => c.name).join(' / '),
        },
      ]
    : [];
  const details = [
    ...categoryDetailMaybe,
    ...getListingDetails({
      publicData,
      metadata,
      listingFieldConfigs: detailFields,
      categoryConfiguration: config.categoryConfiguration,
      intl,
    }),
  ];
  const isNew = isNewListing(currentListing.attributes.createdAt);
  // A listing that is not published yet (a draft, or one waiting for approval) cannot be saved
  const canBeSaved =
    !!currentListing.id &&
    ![LISTING_STATE_DRAFT, LISTING_STATE_PENDING_APPROVAL].includes(
      currentListing.attributes.state
    );

  const handleOrderSubmit = values => {
    const isCurrentlyClosed = currentListing.attributes.state === LISTING_STATE_CLOSED;
    if (isOwnListing || isCurrentlyClosed) {
      window.scrollTo(0, 0);
    } else if (isNegotiation && unitType === REQUEST) {
      // This is to navigate to MakeOfferPage when InvokeNegotiationForm is submitted
      const onNavigateToMakeOfferPage = handleNavigateToMakeOfferPage({
        ...commonParams,
        getListing,
      });
      onNavigateToMakeOfferPage(values);
    } else if (isNegotiation && unitType === OFFER) {
      // This is to navigate to MakeOfferPage when InvokeNegotiationForm is submitted
      const onNavigateToRequestQuotePage = handleNavigateToRequestQuotePage({
        ...commonParams,
        getListing,
      });
      onNavigateToRequestQuotePage(values);
    } else {
      const onSubmit = handleSubmit({
        ...commonParams,
        currentUser,
        callSetInitialValues,
        getListing,
        onInitializeCardPaymentData,
      });
      onSubmit(values);
    }
  };

  // CapeSwap Share kit (22 features, 18): the listing's own price and address for the share
  // picture, and a link preview (Discord, texts) that shows the price next to the title
  const sharePrice = sharePriceText(intl, price);
  const shareUrl = `${config.marketplaceRootURL}${location.pathname}`;
  const sharePreviewMaybe =
    shareKitOn && sharePrice
      ? {
          socialSharing: {
            title: intl.formatMessage(
              { id: 'HeroDrop.shareKit.preview.title' },
              { title, price: sharePrice }
            ),
            description: headDescription,
          },
        }
      : {};

  // CapeSwap Price Check (Build 5): the label compares the price a buyer pays for the item now,
  // so the seller's running sale counts
  const runningSale = shopSalesOn ? runningSaleOf(currentListing) : null;
  const payCents =
    price?.currency === 'USD' ? (runningSale ? runningSale.priceCents : price.amount) : null;

  // CapeSwap trust rebuild (1-1): the description and the seller move to the photo column
  const newOrder = isTrustSwitchOn('itemPageOrder');
  const sellerCard = <ItemSellerCard author={currentListing.author} />;
  // CapeSwap trust rebuild (1-6): public questions and answers, right under the seller, who
  // answers them. Hidden while the "publicQuestions" switch is off.
  const questions = (
    <ListingQuestions
      listing={currentListing}
      isOwnListing={isOwnListing}
      currentUser={currentUser}
    />
  );
  const detailsBlock = (
    <>
      {/* CapeSwap Translate this listing: for a visitor whose browser is set to another language */}
      <TranslateListing
        listing={currentListing}
        show={!isOwnListing && currentListing.attributes?.state === LISTING_STATE_PUBLISHED}
      />
      <ItemDetails
        heading={<FormattedMessage id="ListingPage.detailsTitle" />}
        description={showDescription ? description : null}
        details={details}
      />
      {/* CapeSwap trust rebuild (1-7): "Recent sales on CapeSwap", hidden with fewer than 3.
        While Price Check (Build 5) is on, its panel in the buy box shows the sales instead. */}
      {priceCheckOn ? null : (
        <RecentSalesTable
          recentSales={recentSales}
          publicData={publicData}
          listingFields={listingConfig.listingFields}
        />
      )}
    </>
  );

  // The parts of the buy column, in the order the page has always shown them. While Price Check
  // (Build 5, PRICE_CHECK) is on, the same parts are laid out as a buy box and a facts area
  // (see the columns below); nothing about a part itself changes.
  const chipsPart = (
    <>
      <ItemChips chips={chips} />
    </>
  );
  const titlePart = (
    <>
      {/* The title, with the heart that saves the listing at its right. Under it,
                  the condition card (trust rebuild 1-2), before the price. */}
      <div className={itemCss.titleRow}>
        <h1 className={itemCss.title}>
          <FormattedMessage id="ListingPage.orderTitle" values={{ title: richTitle }} />
        </h1>
        {/* CapeSwap Share kit (22 features, 18): the Share button, then the heart */}
        <div className={itemCss.titleActions}>
          <ShareKit
            title={title}
            price={sharePrice}
            photoUrl={sharePhotoUrlOf(currentListing)}
            url={shareUrl}
            onManageDisableScrolling={onManageDisableScrolling}
          />
          {canBeSaved ? (
            <FavoriteButton
              className={itemCss.favorite}
              listingId={currentListing.id.uuid}
              listingTitle={title}
              variant="round"
            />
          ) : null}
        </div>
      </div>
    </>
  );
  const conditionPart = (
    <>
      {conditionCardOn ? (
        <ConditionCard
          publicData={publicData}
          metadata={metadata}
          listingFields={listingConfig.listingFields}
        />
      ) : null}
    </>
  );
  const pricePart = (
    <>
      <ItemPrice
        // User friction Q6: the seller, for their own fee (invite reward)
        author={ensuredAuthor}
        price={price}
        publicData={publicData}
        validListingTypes={config.listing.listingTypes}
        marketplaceCurrency={config.currency}
        showPromoNote={isGrandOpeningPromoOn()}
        isAuthenticated={isAuthenticated}
        currentUser={currentUser}
        // CapeSwap trust rebuild (1-3): the total from the server's price lines
        lineItems={restOfProps.lineItems}
        lineItemsReady={!restOfProps.fetchLineItemsInProgress && !restOfProps.fetchLineItemsError}
        marketplaceName={config.marketplaceName}
        // User friction #22: sold or closed, so no discount or Gold lines
        isSold={!!soldOrClosed(currentListing)}
      />
      {/* CapeSwap (Rival Radar, finding 17): "3 hearts", "2 people have this in their cart" */}
      <InterestCounts listing={currentListing} />
    </>
  );
  const recentLinePart = (
    <>
      {/* CapeSwap trust rebuild (1-7): "Very Good usually sells for $40 to $55" */}
      <RecentSalesLine recentSales={recentSales} listingFields={listingConfig.listingFields} />
    </>
  );
  const bundlePart = (
    <>
      {/* CapeSwap Bundle and save (22 features, 7): the seller's bundle offer */}
      <BundleNote author={ensuredAuthor} />
    </>
  );
  const pickupPart = (
    <>
      {/* CapeSwap Local pickup (22 features, 9): "Local pickup in Austin, TX." */}
      <PickupListingNote listing={currentListing} />
    </>
  );
  const trustChipsPart = (
    <>
      {/* CapeSwap (fix #18): at most 3 trust chips next to the price, in the owner's
                  order. Everything else is in "Trust details" just below. */}
      <TrustChips
        listing={currentListing}
        author={ensuredAuthor}
        listingFields={listingConfig.listingFields}
      />
    </>
  );
  const trustDetailsPart = (
    <>
      <TrustDetails openForSeller={isOwnAfterMount}>
        {/* CapeSwap Collector fact tags (22 features, 21): the key issue note, and
                    the tags that had no room next to the price */}
        <FactTagsDetails
          listing={currentListing}
          author={ensuredAuthor}
          listingFields={listingConfig.listingFields}
        />
        {/* CapeSwap In-Hand Promise (8): "In hand · ships by Thu, Dec 10" */}
        <InHandPromise listing={currentListing} isOwnListing={isOwnListing} />
        {/* CapeSwap Box Condition Map (1): "Box: 2 flaws", a link down to the map */}
        <BoxFlawsSummary listing={currentListing} />
        {/* CapeSwap Sticker & Seal Check (5): "Sticker shown" and the tip */}
        <StickerCheck
          listing={currentListing}
          listingFields={listingConfig.listingFields}
          onManageDisableScrolling={onManageDisableScrolling}
        />
        {/* CapeSwap Edition Number Guard (6): "#123 of 1,000 · Unique on CapeSwap" */}
        <EditionLine listing={currentListing} isOwnListing={isOwnListing} />
        {/* CapeSwap anti-scam layer 2: "Serial / barcode: ..." (ANTI_SCAM_LOCKED_NUMBERS) */}
        <SerialLine listing={currentListing} />
        {/* CapeSwap Receipt on File (7): "First owner · receipt on file" once approved */}
        <ReceiptOnFile listing={currentListing} />
        {/* CapeSwap Retail Check (3): "Released at $235 in 2019. This one is 15% above
                    retail." While Price Check (Build 5) is on, the line is in its panel. */}
        {priceCheckOn ? null : <RetailCheck price={price} publicData={publicData} />}
        {/* CapeSwap Photo proof: "Photo proof · Dec 7" with the photo */}
        <PhotoProofBadge listing={currentListing} />
        {/* CapeSwap Care Badges (4): smoke-free, pet-free ... */}
        <CareBadges listing={currentListing} />
        {/* CapeSwap History (17): "Sold on CapeSwap in Feb 2027 · Like new then · ..." */}
        <HistoryPanel listing={currentListing} listingFields={listingConfig.listingFields} />
      </TrustDetails>
    </>
  );
  const boostPart = (
    <>
      {/* Boost trust (fix #28): for the seller, "Trust level 3 of 6" and what's left */}
      {isOwnAfterMount && currentListing.attributes?.state === LISTING_STATE_PUBLISHED ? (
        <BoostTrust listing={currentListing} listingFields={listingConfig.listingFields} />
      ) : null}
    </>
  );
  const arrivalPart = (
    <>
      {/* CapeSwap (fix #21): "Arrives about Dec 15 to 18. Estimate for US addresses" */}
      {arrivalShipDays ? <ArrivalEstimate shipDays={arrivalShipDays} /> : null}
    </>
  );
  const orderPart = (
    <>
      {/*
                The template's order panel: the order form with the "Buy now" button on desktop,
                and the fixed "Buy now" bar with the order modal on a phone.
                The page shows the title, the price and the seller itself, so the panel leaves
                them out. No onContactUser is handed to it: the form then has no "contact" link.
              */}
      <OrderPanel
        className={itemCss.orderPanel}
        listing={currentListing}
        isOwnListing={isOwnListing}
        onSubmit={handleOrderSubmit}
        title={<FormattedMessage id="ListingPage.orderTitle" values={{ title: richTitle }} />}
        titleDesktop={false}
        priceInModalOnly
        hideAuthorInfo
        sectionHeadingAs="h2"
        payoutDetailsWarning={payoutDetailsWarning}
        author={ensuredAuthor}
        onManageDisableScrolling={onManageDisableScrolling}
        {...restOfProps}
        validListingTypes={config.listing.listingTypes}
        marketplaceCurrency={config.currency}
        dayCountAvailableForBooking={config.stripe.dayCountAvailableForBooking}
        marketplaceName={config.marketplaceName}
        showListingImage
        heartsPrice={!!hearts.price}
      />
    </>
  );
  // CapeSwap offers (Build 6, OFFERS): "Make offer", and the labels "Offers welcome" and
  // "On hold" with the private price for a buyer who hearted the item. Never an offer amount.
  const offerPart = offersOn ? (
    <MakeOffer listing={currentListing} onManageDisableScrolling={onManageDisableScrolling} />
  ) : null;
  // While buying is closed (LAUNCH_MODE=sellers_only) offers are off, and the page says when
  // they open instead (Rival Radar fixes, round 1)
  const offersOpenPart = <OffersOpenNote listing={currentListing} isOwn={isOwnAfterMount} />;
  const offersNoteOf = show =>
    offersOn ? (
      <OffersNote
        listing={currentListing}
        heartsPrice={isOwnAfterMount ? null : hearts.price}
        show={show}
      />
    ) : null;
  const guaranteePart = (
    <>
      {/* CapeSwap (fix #23): the "CapeSwap Guarantee" badge by the Buy button, with the
                  3 steps of a claim */}
      {!isOwnAfterMount && currentListing.attributes?.state === LISTING_STATE_PUBLISHED ? (
        <GuaranteeBadge />
      ) : null}
      <SealedListingNote listing={currentListing} />
    </>
  );
  const cartPart = (
    <>
      {/* HeroDrop: "Add to cart", under "Buy now". The cart is only a list: every item
                  is still paid for one at a time through the checkout above. */}
      <AddToCartButton listing={currentListing} />
    </>
  );
  // CapeSwap (Rival Radar, finding 17): the payment methods checkout takes, as small icons
  // right under "Add to cart"
  const paymentIconsPart = <PaymentIcons listing={currentListing} />;
  const shipsToPart = (
    <>
      {/* CapeSwap Ships to my country (12): for a visitor outside the United States */}
      <ShipsToNote listing={currentListing} />
    </>
  );
  const closestPart = (
    <>
      {/* CapeSwap Sold out? Closest matches: on a sold or closed listing, the way on */}
      <ClosestMatchesLink listing={currentListing} isOwnListing={isOwnListing} />
      {/* CapeSwap alerts (Build 7, ALERTS): "Tell me when another one is listed" */}
      <SoldAlert listing={currentListing} isOwnListing={isOwnListing} />
    </>
  );
  const photoRequestPart = (
    <>
      {/* CapeSwap Photo Request (2): "Request a photo", and how the buyer's asks went */}
      {/* Fix #15: "Ask about this item" and "Request a photo" side by side */}
      <PhotoRequest
        listing={currentListing}
        isOwnListing={isOwnListing}
        currentUser={currentUser}
        onManageDisableScrolling={onManageDisableScrolling}
        askButton={
          aiFeatures.ask &&
          !isOwnListing &&
          currentListing.attributes?.state === LISTING_STATE_PUBLISHED ? (
            <AskJumpButton />
          ) : null
        }
      />
    </>
  );
  const repairPart = (
    <>
      {/* CapeSwap Repair Desk (20): with box flaws or a condition below Like new */}
      <ListingRepairLink listing={currentListing} />
    </>
  );
  const buyerNotePart = (
    <>
      <p className={itemCss.buyerNote}>
        <FormattedMessage id="HeroDrop.item.buyerNote" />{' '}
        <NamedLink name="TermsOfServicePage" className={itemCss.buyerNoteLink}>
          <FormattedMessage id="HeroDrop.item.buyerNoteLink" />
        </NamedLink>
      </p>
    </>
  );
  const glancePart = (
    <>
      {/* CapeSwap Shipping and returns at a glance, with the guarantee as its last
                  line. While its switch is off, the usual guarantee tile shows here. */}
      <AtAGlance listing={currentListing} />
    </>
  );
  const headsUpPart = (
    <>
      {/* CapeSwap Delivery Heads-Up (9): "Arrives in a 28 lb box ..." with its tags */}
      <DeliveryHeadsUp listing={currentListing} />
    </>
  );
  const sellerPart = (
    <>
      {newOrder ? null : sellerCard}
      {newOrder ? null : questions}
    </>
  );
  const chatPart = (
    <>
      <ItemInfoTile icon={TILE_CHAT}>
        <FormattedMessage id="HeroDrop.item.chatNote" values={{ b: boldText }} />
      </ItemInfoTile>
    </>
  );
  const ownToolsPart = (
    <>
      {/* CapeSwap: Add photo proof, for the seller on their own live listing */}
      {/* CapeSwap offers (Build 6): Send offer to Hearts, for the seller */}
      {offersOn && isOwnAfterMount ? (
        <SendHeartsOffer listing={currentListing} seller={hearts.seller} onSent={hearts.reload} />
      ) : null}
      {isOwnListing ? <OwnListingTools listing={currentListing} config={config} /> : null}
    </>
  );

  return (
    <Page
      title={headTitle}
      scrollingDisabled={scrollingDisabled}
      author={authorDisplayName}
      description={headDescription}
      facebookImages={facebookImages}
      twitterImages={twitterImages}
      {...sharePreviewMaybe}
      {...noIndexMaybe}
      schema={
        // CapeSwap Google search snippets (22 features, 27): one copy of the product data.
        // The fuller one while the feature is on, the older one while it is off.
        searchSnippetsOn
          ? richProductSchema
          : {
              '@context': 'http://schema.org',
              '@type': 'Product',
              description: description,
              name: schemaTitle,
              image: schemaImages,
              offers: {
                '@type': 'Offer',
                url: productURL,
                ...priceForSchemaMaybe(price),
                ...availabilityMaybe,
                ...itemConditionMaybe,
              },
            }
      }
    >
      {shareKitOn ? (
        <SharePreviewTags
          price={price}
          formattedPrice={sharePrice}
          inStock={
            currentListing.currentStock
              ? (currentListing.currentStock.attributes?.quantity || 0) > 0
              : undefined
          }
        />
      ) : null}
      <LayoutSingleColumn className={itemCss.pageRoot} topbar={topbar} footer={<FooterContainer />}>
        <div className={classNames(itemCss.itemPage, { [itemCss.itemPageBuyBox]: priceCheckOn })}>
          <Notifications
            mounted={mounted}
            listing={currentListing}
            isOwnListing={isOwnListing}
            noPayoutDetailsSetWithOwnListing={noPayoutDetailsSetWithOwnListing}
            currentUser={currentUser}
            className={itemCss.actionBar}
            editParams={{
              id: listingId.uuid,
              slug: listingSlug,
              type: listingPathParamType,
              tab: listingTab,
            }}
          />
          {familyGate.gated ? <FamilyModeNotice onShowAnyway={familyGate.showAnyway} /> : null}
          <div className={itemCss.familyContent} {...familyGate.contentAttributes}>
            <ItemBreadcrumb categoryPath={categoryPath} universe={universeCrumb} title={title} />

            <div
              className={classNames(itemCss.top, {
                [itemCss.topWithPhotos]: showListingImage,
                [itemCss.topNewOrder]: newOrder,
                [itemCss.topBuyBox]: priceCheckOn,
              })}
            >
              {showListingImage ? (
                <div className={itemCss.photoColumn}>
                  <SectionGallery
                    rootClassName={itemCss.gallery}
                    listing={currentListing}
                    variantPrefix={config.layout.listingImage.variantPrefix}
                    aspectWidth={config.layout.listingImage.aspectWidth}
                    aspectHeight={config.layout.listingImage.aspectHeight}
                  />
                  {isNew ? (
                    <span className={itemCss.newTag}>
                      <FormattedMessage id="HeroDrop.listingCard.newTag" />
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className={classNames(itemCss.infoColumn, { [itemCss.buyBox]: priceCheckOn })}>
                {priceCheckOn ? (
                  <>
                    {/* CapeSwap Price Check (Build 5, PRICE_CHECK): the buy box. The title, the
                      price, the Price Check label, "Buy now", "Add to cart" and the Guarantee
                      come first and fit on a 1366 by 768 screen; the box stays on screen while
                      the page scrolls (ItemPage.module.css, .buyBox). "Make offer" (Build 6)
                      is to share the row with "Add to cart", so the box grows no taller.
                      Everything else that was in this column is in the facts area below. */}
                    {/* The chips say what the breadcrumb says. While the columns stack they are
                      over the title as always; with two columns they open the facts area. */}
                    <div className={itemCss.onlyStacked}>{chipsPart}</div>
                    {titlePart}
                    {/* The condition card keeps its place before the price while the columns
                      stack (phones and tablets). With two columns it is under the photos. */}
                    <div className={itemCss.onlyStacked}>{conditionPart}</div>
                    {pricePart}
                    <PriceCheckSummary
                      ready={priceCheck.ready}
                      data={priceCheck.data}
                      priceCents={payCents}
                    />
                    {/* CapeSwap offers (Build 6): "On hold" and the private price for Hearts
                      are by the price. "Offers welcome" is beside the Guarantee badge and
                      "Make offer" beside "Add to cart", so the box grows no taller. */}
                    {offersNoteOf('notes')}
                    {orderPart}
                    {offersOn ? (
                      <div className={itemCss.buyRow}>
                        {cartPart}
                        {offerPart}
                      </div>
                    ) : (
                      cartPart
                    )}
                    {paymentIconsPart}
                    {offersOn ? (
                      <div className={itemCss.badgeRow}>
                        {guaranteePart}
                        {offersNoteOf('welcome')}
                      </div>
                    ) : showOffersOpen ? (
                      <div className={itemCss.badgeRow}>
                        {guaranteePart}
                        {offersOpenPart}
                      </div>
                    ) : (
                      guaranteePart
                    )}
                    {arrivalPart}
                    {bundlePart}
                    {pickupPart}
                    {shipsToPart}
                    {closestPart}
                    <PriceCheckDetails
                      ready={priceCheck.ready}
                      data={priceCheck.data}
                      price={price}
                      publicData={publicData}
                      listingFields={listingConfig.listingFields}
                    />
                  </>
                ) : (
                  <>
                    {chipsPart}
                    {titlePart}
                    {conditionPart}
                    {pricePart}
                    {recentLinePart}
                    {bundlePart}
                    {pickupPart}
                    {trustChipsPart}
                    {trustDetailsPart}
                    {boostPart}
                    {arrivalPart}
                    {offersNoteOf('all')}
                    {orderPart}
                    {offerPart}
                    {offersOpenPart}
                    {guaranteePart}
                    {cartPart}
                    {paymentIconsPart}
                    {shipsToPart}
                    {closestPart}
                    {photoRequestPart}
                    {repairPart}
                    {buyerNotePart}
                    {glancePart}
                    {headsUpPart}
                    {sellerPart}
                    {chatPart}
                    {ownToolsPart}
                  </>
                )}
              </div>

              {/* CapeSwap Price Check (Build 5): what the buy box no longer holds, under the photos
                (and, when the columns stack, right after the buy box) */}
              {priceCheckOn ? (
                <div className={itemCss.factsArea}>
                  <div className={itemCss.onlyColumns}>{chipsPart}</div>
                  {conditionCardOn ? (
                    <div className={itemCss.onlyColumns}>
                      <ConditionCard
                        publicData={publicData}
                        metadata={metadata}
                        listingFields={listingConfig.listingFields}
                        titleId="capeswapConditionCardTitleColumns"
                      />
                    </div>
                  ) : null}
                  {trustChipsPart}
                  {trustDetailsPart}
                  {boostPart}
                  {photoRequestPart}
                  {repairPart}
                  {buyerNotePart}
                  {glancePart}
                  {headsUpPart}
                  {sellerPart}
                  {chatPart}
                  {ownToolsPart}
                </div>
              ) : null}

              {/* CapeSwap trust rebuild (1-1): the description and the seller, in the photo
                column under the photos. When the columns stack (phones), they come after the
                whole buy column. */}
              {newOrder ? <div className={itemCss.detailsArea}>{detailsBlock}</div> : null}
              {newOrder ? (
                <div className={itemCss.sellerArea}>
                  {sellerCard}
                  {questions}
                </div>
              ) : null}

              {/* CapeSwap AI: a shopper's question, answered from this listing only. Not on the
                seller's own listing, and only on a published one. Hidden while it's off.
                With two columns it sits in the photo column, under the photos (and, in the
                new order, under the description and the seller); when the columns stack it
                comes after the buy column. */}
              <AskThisItem
                className={itemCss.ask}
                listingId={currentListing.id?.uuid}
                show={!isOwnListing && currentListing.attributes?.state === LISTING_STATE_PUBLISHED}
              />
            </div>

            <div className={itemCss.below}>
              <ClosestMatches
                listing={currentListing}
                isOwnListing={isOwnListing}
                config={config}
              />
              {newOrder ? null : detailsBlock}
              {/* CapeSwap: the seller's condition answers and what's in the box */}
              <ItemFacts publicData={publicData} hideCondition={conditionCardOn} />
              {/* CapeSwap Box Condition Map (1): the box drawing with the seller's dots */}
              <BoxConditionMap
                listing={currentListing}
                onManageDisableScrolling={onManageDisableScrolling}
              />
              {/* Console fields that are not part of the list above: long texts, option lists, videos */}
              <CustomListingFields
                showDetails={false}
                sectionRootClassName={itemCss.extraSection}
                publicData={publicData}
                metadata={metadata}
                listingFieldConfigs={detailFields}
                categoryConfiguration={config.categoryConfiguration}
                intl={intl}
              />
              <SectionMapMaybe
                rootClassName={itemCss.mapSection}
                geolocation={geolocation}
                publicData={publicData}
                listingId={currentListing.id}
                mapsConfig={config.maps}
              />
              <SectionReviews
                rootClassName={itemCss.reviews}
                headingClassName={itemCss.reviewsTitle}
                hideWhenEmpty
                reviews={reviews}
                fetchReviewsError={fetchReviewsError}
              />
              {/* CapeSwap "More from this seller" and "Similar items" (Rival Radar, finding 16) */}
              <MoreItems listing={currentListing} config={config} />
              {/* CapeSwap (fix #42): "Report this listing", last on the page */}
              <ListingReportLinks
                listing={currentListing}
                isOwnListing={isOwnListing}
                currentUser={currentUser}
                onManageDisableScrolling={onManageDisableScrolling}
              />
            </div>
          </div>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

/**
 * The ListingPage component with carousel layout.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.params - The path params object
 * @param {string} props.params.id - The listing id
 * @param {string} props.params.slug - The listing slug
 * @param {LISTING_PAGE_DRAFT_VARIANT | LISTING_PAGE_PENDING_APPROVAL_VARIANT} props.params.variant - The listing variant
 * @param {Function} props.onManageDisableScrolling - The on manage disable scrolling function
 * @param {boolean} props.isAuthenticated - Whether the user is authenticated
 * @param {Function} props.getListing - The get listing function
 * @param {Function} props.getOwnListing - The get own listing function
 * @param {Object} props.currentUser - The current user
 * @param {boolean} props.scrollingDisabled - Whether scrolling is disabled
 * @param {string} props.inquiryModalOpenForListingId - The inquiry modal open for the specific listing id
 * @param {propTypes.error} props.showListingError - The show listing error
 * @param {Function} props.callSetInitialValues - The call page-specific setInitialValues function, which is given to this function as a parameter
 * @param {Array<propTypes.review>} props.reviews - The reviews
 * @param {propTypes.error} props.fetchReviewsError - The fetch reviews error
 * @param {Object<string, Object>} props.monthlyTimeSlots - The monthly time slots. E.g. { '2019-11': { timeSlots: [], fetchTimeSlotsInProgress: false, fetchTimeSlotsError: null } }
 * @param {Object<string, Object>} props.timeSlotsForDate - The time slots for date. E.g. { '2019-11-01': { timeSlots: [], fetchedAt: 1572566400000, fetchTimeSlotsError: null, fetchTimeSlotsInProgress: false } }
 * @param {boolean} props.sendInquiryInProgress - Whether the send inquiry is in progress
 * @param {propTypes.error} props.sendInquiryError - The send inquiry error
 * @param {Function} props.onSendInquiry - The on send inquiry function
 * @param {Function} props.onInitializeCardPaymentData - The on initialize card payment data function
 * @param {Function} props.onFetchTimeSlots - The on fetch time slots function
 * @param {Function} props.onFetchTransactionLineItems - The on fetch transaction line items function
 * @param {Array<propTypes.transactionLineItem>} props.lineItems - The line items
 * @param {boolean} props.fetchLineItemsInProgress - Whether the fetch line items is in progress
 * @param {propTypes.error} props.fetchLineItemsError - The fetch line items error
 * @returns {JSX.Element} listing page component
 */
const ListingPage = props => {
  const dispatch = useDispatch();
  const store = useStore();

  const { isAuthenticated } = useSelector(state => state.auth);
  const {
    showListingError,
    reviews,
    fetchReviewsError,
    monthlyTimeSlots,
    timeSlotsForDate,
    sendInquiryInProgress,
    sendInquiryError,
    lineItems,
    fetchLineItemsInProgress,
    fetchLineItemsError,
    inquiryModalOpenForListingId,
  } = useSelector(state => state.ListingPage);
  const currentUser = useSelector(state => state.user?.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const getListing = useCallback(
    id => {
      const state = store.getState();
      const ref = { id, type: 'listing' };
      const listings = getMarketplaceEntities(state, [ref]);
      return listings.length === 1 ? listings[0] : null;
    },
    [store]
  );
  const getOwnListing = useCallback(
    id => {
      const state = store.getState();
      const ref = { id, type: 'ownListing' };
      const listings = getMarketplaceEntities(state, [ref]);
      return listings.length === 1 ? listings[0] : null;
    },
    [store]
  );

  const onManageDisableScrolling = useCallback(
    (componentId, disableScrolling) =>
      dispatch(manageDisableScrolling(componentId, disableScrolling)),
    [dispatch]
  );
  const callSetInitialValues = useCallback(
    (setInitialValuesFn, values, saveToSessionStorage) =>
      dispatch(setInitialValuesFn(values, saveToSessionStorage)),
    [dispatch]
  );
  const onFetchTransactionLineItems = useCallback(
    params => dispatch(fetchTransactionLineItems(params)),
    [dispatch]
  );
  const onSendInquiry = useCallback((listing, message) => dispatch(sendInquiry(listing, message)), [
    dispatch,
  ]);
  const onInitializeCardPaymentData = useCallback(() => dispatch(initializeCardPaymentData()), [
    dispatch,
  ]);
  const onFetchTimeSlots = useCallback(
    (listingId, start, end, timeZone, options) =>
      dispatch(fetchTimeSlots(listingId, start, end, timeZone, options)),
    [dispatch]
  );

  return (
    <ListingPageAccessWrapper
      {...props}
      PageComponent={ListingPageComponent}
      isAuthenticated={isAuthenticated}
      currentUser={currentUser}
      getListing={getListing}
      getOwnListing={getOwnListing}
      scrollingDisabled={scrollingDisabled}
      inquiryModalOpenForListingId={inquiryModalOpenForListingId}
      showListingError={showListingError}
      reviews={reviews}
      fetchReviewsError={fetchReviewsError}
      monthlyTimeSlots={monthlyTimeSlots}
      timeSlotsForDate={timeSlotsForDate}
      lineItems={lineItems}
      fetchLineItemsInProgress={fetchLineItemsInProgress}
      fetchLineItemsError={fetchLineItemsError}
      sendInquiryInProgress={sendInquiryInProgress}
      sendInquiryError={sendInquiryError}
      onManageDisableScrolling={onManageDisableScrolling}
      callSetInitialValues={callSetInitialValues}
      onFetchTransactionLineItems={onFetchTransactionLineItems}
      onSendInquiry={onSendInquiry}
      onInitializeCardPaymentData={onInitializeCardPaymentData}
      onFetchTimeSlots={onFetchTimeSlots}
    />
  );
};

export default ListingPage;
