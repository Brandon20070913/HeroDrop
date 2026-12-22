import React, { useState } from 'react';
import classNames from 'classnames';

// Import configs and util modules
import { FormattedMessage } from '../../../../util/reactIntl';
import { LISTING_STATE_DRAFT, STOCK_INFINITE_ITEMS, propTypes } from '../../../../util/types';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { isValidCurrencyForTransactionProcess } from '../../../../util/fieldHelpers';
import { useFirst } from '../../../../util/capeswapFirsts';
import { useOffersOn } from '../../../../util/capeswapOffers';
import { offerInitialValues, offerUpdate } from '../CapeSwapOffers/OfferFields';
// CapeSwap sealed item protection (Fix 5): "Only sell to trusted buyers"
import { trustedOnlyInitialValues, trustedOnlyUpdate } from '../CapeSwapOffers/TrustedOnlyField';
import { serialInitialValues, serialUpdate } from '../CapeSwapAntiScam/SerialField';
import { useSelector } from 'react-redux';
import { antiScamOf, sealedSettingsOf } from '../../../../ducks/capeswapSealed.duck';

// Import shared components
import { H3, ListingLink } from '../../../../components';

// Import modules from this directory
import EditListingPricingAndStockForm from './EditListingPricingAndStockForm';
import { firstsPriceInitialValues, firstsPriceUpdate } from '../CapeSwapFirsts/FirstsPriceFields';
import { partFitsItemType } from '../../../../util/capeswapTrustLevel';
import {
  gradedInitialValues,
  gradedSuggestionOf,
  gradedUpdateFromValues,
  isSellFormOrderOn,
} from '../../../../util/capeswapGrades';
// CapeSwap AI: the seller checks what the AI filled in before publishing
import AiReviewBox, { isReviewDone, needsAiReview } from '../CapeSwapAi/AiReviewBox';
import css from './EditListingPricingAndStockPanel.module.css';

const { Money } = sdkTypes;
const BILLIARD = 1000000000000000;

const getListingTypeConfig = (publicData, listingTypes) => {
  const selectedListingType = publicData.listingType;
  return listingTypes.find(conf => conf.listingType === selectedListingType);
};

const getInitialValues = props => {
  const { listing, listingTypes } = props;
  const isPublished = listing?.id && listing?.attributes?.state !== LISTING_STATE_DRAFT;
  const price = listing?.attributes?.price;
  const currentStock = listing?.currentStock;

  const publicData = listing?.attributes?.publicData;
  const listingTypeConfig = getListingTypeConfig(publicData, listingTypes);
  const hasInfiniteStock = STOCK_INFINITE_ITEMS.includes(listingTypeConfig?.stockType);

  // The listing resource has a relationship: `currentStock`,
  // which you should include when making API calls.
  // Note: infinite stock is refilled to billiard using "stockUpdateMaybe"
  const currentStockQuantity = currentStock?.attributes?.quantity;
  const stock =
    currentStockQuantity != null
      ? currentStockQuantity
      : isPublished
      ? 0
      : hasInfiniteStock
      ? BILLIARD
      : 1;
  const stockTypeInfinity = [];

  // CapeSwap Retail Check (3) and Add a Protector (13): what was saved before
  const firstsValues = firstsPriceInitialValues(publicData, price?.currency || 'USD');
  // CapeSwap trust rebuild (4-1): "4. Professionally graded?"
  // RR-12: with what Snap and list read on the slab, for the seller to check
  const gradedValues = isSellFormOrderOn()
    ? { ...gradedInitialValues(publicData), ...gradedSuggestionOf(listing).values }
    : {};

  // CapeSwap offers (Build 6): "Allow offers" and the seller's two hidden amounts
  const offerValues = offerInitialValues(listing, price?.currency || 'USD');

  return {
    price,
    stock,
    stockTypeInfinity,
    ...firstsValues,
    ...gradedValues,
    ...offerValues,
    ...trustedOnlyInitialValues(publicData),
    ...serialInitialValues(publicData),
  };
};

/**
 * The EditListingPricingAndStockPanel component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {propTypes.ownListing} props.listing - The listing object
 * @param {string} props.marketplaceCurrency - The marketplace currency (e.g. 'USD')
 * @param {number} props.listingMinimumPriceSubUnits - The listing minimum price sub units
 * @param {Array<propTypes.listingType>} props.listingTypes - The listing types
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {Function} props.onSubmit - The submit function
 * @param {string} props.submitButtonText - The submit button text
 * @param {boolean} props.panelUpdated - Whether the panel is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Object} props.errors - The errors object
 * @returns {JSX.Element}
 */
const EditListingPricingAndStockPanel = props => {
  // State is needed since re-rendering would overwrite the values during XHR call.
  const [state, setState] = useState({ initialValues: getInitialValues(props) });

  const {
    className,
    rootClassName,
    listing,
    marketplaceCurrency,
    listingMinimumPriceSubUnits,
    listingTypes,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors,
    updatePageTitle: UpdatePageTitle,
    intl,
    quickList = false,
    trustLevel = null,
  } = props;

  const classes = classNames(rootClassName || css.root, className);
  const initialValues = state.initialValues;
  const isRetailCheckOn = useFirst('retailCheck');
  const isProtectorOn = useFirst('protector');
  // CapeSwap offers (Build 6): on only while the server setting OFFERS is "true"
  const offersOn = useOffersOn();
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2: "Only sell to trusted buyers" from $150 while ANTI_SWAP_PLUS is on
  const antiSwapOn = sealedSettings.antiSwap === true;
  // CapeSwap anti-scam layer 2: the serial number or barcode
  const lockedNumbersOn = useSelector(antiScamOf).lockedNumbers === true;
  // Quick list (fix #28): the retail price and the protector are "Boost trust", after the
  // listing is live, and only for the item types they fit
  const itemTypeData = { categoryLevel1: listing?.attributes?.publicData?.categoryLevel1 };
  const showRetail = isRetailCheckOn && !quickList && partFitsItemType('retail', itemTypeData);
  const showProtector = isProtectorOn && !quickList && partFitsItemType('protector', itemTypeData);
  const showLaterNote = quickList && (isRetailCheckOn || isProtectorOn);
  // CapeSwap trust rebuild (4-1): with the new order the price step asks "Professionally
  // graded?", and it is where the seller has seen the condition, the flaws and the price, so the
  // AI check ("Check before you publish") is here instead of in the photos step
  const sellFormOrder = isSellFormOrderOn();
  const [aiChecks, setAiChecks] = useState({});
  const showAiReview = sellFormOrder && needsAiReview(listing);
  const aiReviewMissing = showAiReview && !isReviewDone(aiChecks);
  const aiMeta = listing?.attributes?.privateData?.capeswapAi;
  // RR-12: which graded answers are the AI's, for their "AI suggestion" mark
  const [gradedNotes] = useState(() => gradedSuggestionOf(listing).notes);

  // Form needs to know data from listingType
  const publicData = listing?.attributes?.publicData;
  const unitType = publicData?.unitType;
  const listingTypeConfig = getListingTypeConfig(publicData, listingTypes);
  const transactionProcessAlias = listingTypeConfig?.transactionType?.alias;

  const hasInfiniteStock = STOCK_INFINITE_ITEMS.includes(listingTypeConfig?.stockType);

  const isPublished = listing?.id && listing?.attributes?.state !== LISTING_STATE_DRAFT;

  // Don't render the form if the assigned currency is different from the marketplace currency
  // or if transaction process is incompatible with selected currency
  const isStripeCompatibleCurrency = isValidCurrencyForTransactionProcess(
    transactionProcessAlias,
    marketplaceCurrency,
    'stripe'
  );
  const priceCurrencyValid = !isStripeCompatibleCurrency
    ? false
    : marketplaceCurrency && initialValues.price instanceof Money
    ? initialValues.price?.currency === marketplaceCurrency
    : !!marketplaceCurrency;

  const panelHeadingProps = isPublished
    ? {
        id: 'EditListingPricingAndStockPanel.title',
        values: { listingTitle: <ListingLink listing={listing} />, lineBreak: <br /> },
        messageProps: { listingTitle: listing.attributes.title },
      }
    : {
        id: 'EditListingPricingAndStockPanel.createListingTitle',
        values: { lineBreak: <br /> },
        messageProps: {},
      };

  return (
    <main className={classes}>
      <UpdatePageTitle
        panelHeading={intl.formatMessage(
          { id: panelHeadingProps.id },
          { ...panelHeadingProps.messageProps }
        )}
      />
      <H3 as="h1">
        <FormattedMessage id={panelHeadingProps.id} values={{ ...panelHeadingProps.values }} />
      </H3>
      {trustLevel}
      {showAiReview ? (
        <AiReviewBox
          meta={aiMeta}
          checks={aiChecks}
          onChange={(item, checked) => setAiChecks(current => ({ ...current, [item]: checked }))}
        />
      ) : null}
      {priceCurrencyValid ? (
        <EditListingPricingAndStockForm
          className={css.form}
          initialValues={initialValues}
          onSubmit={values => {
            const { price, stock, stockTypeInfinity } = values;

            // Update stock only if the value has changed, or stock is infinity in stockType,
            // but not current stock is a small number (might happen with old listings)
            // NOTE: this is going to be used on a separate call to API
            // in EditListingPage.duck.js: sdk.stock.compareAndSet();

            const hasStockTypeInfinityChecked = stockTypeInfinity?.[0] === 'infinity';
            const hasNoCurrentStock = listing?.currentStock?.attributes?.quantity == null;
            const hasStockQuantityChanged = stock && stock !== initialValues.stock;
            // currentStockQuantity is null or undefined, return null - otherwise use the value
            const oldTotal = hasNoCurrentStock ? null : initialValues.stock;
            const stockUpdateMaybe =
              hasInfiniteStock && (hasNoCurrentStock || hasStockTypeInfinityChecked)
                ? {
                    stockUpdate: {
                      oldTotal,
                      newTotal: BILLIARD,
                    },
                  }
                : hasNoCurrentStock || hasStockQuantityChanged
                ? {
                    stockUpdate: {
                      oldTotal,
                      newTotal: stock,
                    },
                  }
                : {};

            // CapeSwap 20 Firsts: what the price step adds to public data (nothing while off)
            const firstsPublicData = firstsPriceUpdate(values, {
              retailCheck: isRetailCheckOn,
              protector: isProtectorOn,
            });
            // CapeSwap trust rebuild (4-1): the grading company, score and certificate number
            const gradedPublicData = sellFormOrder ? gradedUpdateFromValues(values) : {};
            // CapeSwap offers (Build 6): the switch (public) and the hidden amounts (private).
            // Nothing while OFFERS is off.
            const offers = offersOn ? offerUpdate(values) : { publicData: {}, privateData: {} };
            const pricePublicData = {
              ...firstsPublicData,
              ...gradedPublicData,
              ...offers.publicData,
              // Sealed item protection (Fix 5): nothing while it is off
              ...(sealedOn ? trustedOnlyUpdate(values, { antiSwap: antiSwapOn }) : {}),
              // Anti-scam layer 2: nothing while it is off
              ...(lockedNumbersOn ? serialUpdate(values) : {}),
            };
            const firstsPublicDataMaybe =
              Object.keys(pricePublicData).length > 0 ? { publicData: pricePublicData } : {};
            // CapeSwap AI: record that the seller checked the AI's suggestions
            const aiReviewed = showAiReview
              ? {
                  capeswapAi: {
                    ...aiMeta,
                    needsReview: false,
                    reviewedAt: new Date().toISOString(),
                  },
                }
              : {};
            const pricePrivateData = { ...aiReviewed, ...offers.privateData };
            const aiReviewedMaybe =
              Object.keys(pricePrivateData).length > 0 ? { privateData: pricePrivateData } : {};

            // New values for listing attributes
            const updateValues = {
              price,
              ...stockUpdateMaybe,
              ...firstsPublicDataMaybe,
              ...aiReviewedMaybe,
            };
            // Save the initialValues to state
            // Otherwise, re-rendering would overwrite the values during XHR call.
            setState({
              initialValues: {
                price,
                stock: stockUpdateMaybe?.stockUpdate?.newTotal || stock,
                stockTypeInfinity,
                firstsRetailPrice: values.firstsRetailPrice || null,
                firstsReleaseYear: values.firstsReleaseYear || '',
                firstsProtectorType: values.firstsProtectorType || '',
                firstsProtectorPrice: values.firstsProtectorType
                  ? values.firstsProtectorPrice || null
                  : null,
                capeswapOffersAllowed: values.capeswapOffersAllowed !== false,
                capeswapTrustedOnly: values.capeswapTrustedOnly === true,
                capeswapSerialOrBarcode: values.capeswapSerialOrBarcode || '',
                capeswapOfferAccept: values.capeswapOfferAccept || null,
                capeswapOfferDecline: values.capeswapOfferDecline || null,
                ...(sellFormOrder
                  ? {
                      capeswapGraded: values.capeswapGraded || 'no',
                      capeswapGradingCompany: values.capeswapGradingCompany || '',
                      capeswapGradeScore: values.capeswapGradeScore || '',
                      capeswapCertNumber: values.capeswapCertNumber || '',
                    }
                  : {}),
              },
            });
            onSubmit(updateValues);
          }}
          listingMinimumPriceSubUnits={listingMinimumPriceSubUnits}
          marketplaceCurrency={marketplaceCurrency}
          listingType={listingTypeConfig}
          unitType={unitType}
          saveActionMsg={submitButtonText}
          disabled={disabled || aiReviewMissing}
          ready={ready}
          updated={panelUpdated}
          updateInProgress={updateInProgress}
          fetchErrors={errors}
          // CapeSwap New seller limits (22 features, 3): a listing that is live already counts
          // among the seller's open listings
          isLiveListing={['published', 'pendingApproval'].includes(listing?.attributes?.state)}
          showRetail={showRetail}
          showProtector={showProtector}
          showLaterNote={showLaterNote}
          listingId={listing?.id?.uuid}
          showGraded={sellFormOrder}
          gradedNotes={sellFormOrder ? gradedNotes : null}
        />
      ) : (
        <div className={css.priceCurrencyInvalid}>
          <FormattedMessage
            id="EditListingPricingAndStockPanel.listingPriceCurrencyInvalid"
            values={{ marketplaceCurrency }}
          />
        </div>
      )}
    </main>
  );
};

export default EditListingPricingAndStockPanel;
