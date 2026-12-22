import React, { useState } from 'react';
import isEqual from 'lodash/isEqual';
import { Field, Form as FinalForm } from 'react-final-form';
import arrayMutators from 'final-form-arrays';
import classNames from 'classnames';

// Import configs and util modules
import appSettings from '../../../../config/settings';
import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { STOCK_INFINITE_ITEMS, STOCK_MULTIPLE_ITEMS, propTypes } from '../../../../util/types';
import { isOldTotalMismatchStockError } from '../../../../util/errors';
import * as validators from '../../../../util/validators';
import { formatMoney } from '../../../../util/currency';
import { plainMoney } from '../../../../util/capeswapSafety';
import { types as sdkTypes } from '../../../../util/sdkLoader';

import { getPolicyLinkProps, POLICY_FEES } from '../../../../util/heroDropPolicy';
import { getMoneyPercents } from '../../../../util/capeswapMoney';
import { useOwnSellerFee } from '../../../../util/capeswapDeals';
import { useLaunchBasic } from '../../../../util/capeswapLaunchBasics';
import { usePriceCheckOn } from '../../../../util/capeswapPriceCheck';

// Import shared components
import {
  Button,
  Form,
  FieldCurrencyInput,
  FieldCheckboxGroup,
  FieldTextInput,
  PolicyPageLink,
  MissingFieldsNote,
} from '../../../../components';

// Import modules from this directory
import {
  PayoutPreview,
  SellPriceBreakdown,
  TakeHomeBox,
  isPayoutPreviewOn,
} from './CapeSwapSellMoney';
import { FirstsPriceFields, FirstsProtectorFields } from '../CapeSwapFirsts/FirstsPriceFields';
import {
  LowPriceNote,
  SellerCapNote,
  SellerLimitsNote,
  useSellerLimits,
} from '../../../../components/CapeSwapSafety/PriceNotes';
import SellerProtectionLink from '../../../../components/CapeSwapSellerProtection/SellerProtectionLink';
import PriceHelp from './PriceHelp';
import PriceItRight from './PriceItRight';
import OfferFields from '../CapeSwapOffers/OfferFields';
import TrustedOnlyField from '../CapeSwapOffers/TrustedOnlyField';
import SerialField from '../CapeSwapAntiScam/SerialField';
import RecentSalesHint from './RecentSalesHint';
// CapeSwap trust rebuild (4-1): "4. Professionally graded?" and "5. Price"
import GradedFields, { PriceTitle } from '../CapeSwapTrust/GradedFields';
import css from './EditListingPricingAndStockForm.module.css';

const { Money } = sdkTypes;
const MILLION = 1000000;

/**
 * CapeSwap money: the line under the breakdown, "Buyers see one simple price. CapeSwap's 10% fee
 * comes out only when your item sells.", with "How fees work ›", which opens the Fees page in a
 * new tab (so a seller in the middle of the form loses nothing). The link shows only while the
 * policy links are switched on (config/configHeroDropPolicy.js).
 *
 * The percent is read from config/configMoney.js.
 */
const SellFeeNote = () => {
  const intl = useIntl();
  const hasFeesPage = !!getPolicyLinkProps(POLICY_FEES);
  // User friction Q5: while an invite reward runs, "Your CapeSwap fee is 5% until Mar 2."
  const ownFee = useOwnSellerFee();
  const until = ownFee.until ? new Date(ownFee.until) : null;
  return (
    <p className={css.heroDropFeeNote}>
      <FormattedMessage
        id="HeroDrop.sell.money.simplePrice"
        values={{ percent: getMoneyPercents().sellerFee }}
      />
      {until && !isNaN(until.getTime()) ? (
        <>
          {' '}
          <FormattedMessage
            id="HeroDrop.invite.feeNow"
            values={{
              percent: ownFee.percent,
              date: intl.formatDate(until, { year: 'numeric', month: 'short', day: 'numeric' }),
            }}
          />
        </>
      ) : null}
      {hasFeesPage ? (
        <>
          {' '}
          <PolicyPageLink
            page={POLICY_FEES}
            className={css.heroDropFeeLink}
            newTab
            ariaLabel={intl.formatMessage({ id: 'HeroDrop.sell.feeNoteLabel' })}
          >
            <FormattedMessage id="HeroDrop.sell.feeNote" />
          </PolicyPageLink>
        </>
      ) : null}
    </p>
  );
};

/**
 * CapeSwap launch basics, Build 4: "Seller Protection ›" under the fee note, opening the page in a
 * new tab. Nothing while the build is off.
 */
const SellerProtectionNote = () => {
  const intl = useIntl();
  const isOn = useLaunchBasic('sellerProtection');
  if (!isOn) {
    return null;
  }
  return (
    <p className={css.heroDropFeeNote}>
      <SellerProtectionLink
        className={css.heroDropFeeLink}
        newTab
        ariaLabel={intl.formatMessage({ id: 'HeroDrop.launch.sellerProtection.newTabLabel' })}
      >
        <FormattedMessage id="HeroDrop.launch.sellerProtection.link" />
      </SellerProtectionLink>
    </p>
  );
};

const getPriceValidators = (
  listingMinimumPriceSubUnits,
  marketplaceCurrency,
  intl,
  sellerLimits
) => {
  const priceRequiredMsgId = { id: 'EditListingPricingAndStockForm.priceRequired' };
  const priceRequiredMsg = intl.formatMessage(priceRequiredMsgId);
  const priceRequired = validators.required(priceRequiredMsg);

  const minPriceRaw = new Money(listingMinimumPriceSubUnits, marketplaceCurrency);
  const minPrice = formatMoney(intl, minPriceRaw);
  const priceTooLowMsgId = { id: 'EditListingPricingAndStockForm.priceTooLow' };
  const priceTooLowMsg = intl.formatMessage(priceTooLowMsgId, { minPrice });
  const minPriceRequired = validators.moneySubUnitAmountAtLeast(
    priceTooLowMsg,
    listingMinimumPriceSubUnits
  );

  // CapeSwap New seller limits (22 features, 3): a new seller's price can't be over $500.
  // (The server checks it too, so this is only the kind early word.)
  const maxCents = sellerLimits?.maxPriceCents;
  const maxPriceMsg = maxCents
    ? intl.formatMessage(
        { id: 'HeroDrop.safety.limits.priceTooHigh' },
        {
          maxPrice: plainMoney(intl, new Money(maxCents, marketplaceCurrency)),
          salesNeeded: sellerLimits.salesNeeded,
        }
      )
    : null;
  const maxPriceCheck = value =>
    maxCents && value instanceof Money && value.amount > maxCents ? maxPriceMsg : undefined;

  return listingMinimumPriceSubUnits
    ? validators.composeValidators(priceRequired, minPriceRequired, maxPriceCheck)
    : validators.composeValidators(priceRequired, maxPriceCheck);
};

/**
 * If stock type is changed to infinity (on the fly),
 * we show checkbox for providers to update their current stock to infinity.
 * This is created to avoid overselling problem, if operator changes stock type
 * from finite to infinite. I.e. the provider notices, if stock management configuration has changed.
 *
 * Note 1: infinity is faked using billiard aka 10^15
 * Note 2: If stock is less than a million (10^6) items, we show this checkbox component.
 *
 * @param {Object} props contains { hasInfiniteStock, currentStock, formId, intl }
 * @returns a component containing checkbox group (stockTypeInfinity) with one key: infinity
 */
const UpdateStockToInfinityCheckboxMaybe = ({ hasInfiniteStock, currentStock, formId, intl }) => {
  return hasInfiniteStock && currentStock != null && currentStock < MILLION ? (
    <div className={css.input}>
      <p>
        <FormattedMessage
          id="EditListingPricingAndStockForm.updateToInfiniteInfo"
          values={{
            currentStock,
            b: msgFragment => <b>{msgFragment}</b>,
          }}
        />
      </p>
      <FieldCheckboxGroup
        id={`${formId}.stockTypeInfinity`}
        name="stockTypeInfinity"
        options={[
          {
            key: 'infinity',
            label: intl.formatMessage({
              id: 'EditListingPricingAndStockForm.updateToInfinite',
            }),
          },
        ]}
        validate={validators.requiredFieldArrayCheckbox(
          intl.formatMessage({
            id: 'EditListingPricingAndStockForm.updateToInfiniteRequired',
          })
        )}
      />
    </div>
  ) : null;
};

/**
 * The EditListingPricingAndStockForm component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.formId] - The form id
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {propTypes.ownListing} props.listing - The listing object
 * @param {propTypes.listingType} props.listingType - The listing types config
 * @param {string} props.unitType - The unit type (e.g. 'item')
 * @param {string} props.marketplaceCurrency - The marketplace currency (e.g. 'USD')
 * @param {number} props.listingMinimumPriceSubUnits - The listing minimum price sub units
 * @param {boolean} [props.autoFocus] - Whether the form should autofocus
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {boolean} props.updated - Whether the form is updated
 * @param {boolean} props.updateInProgress - Whether the form is updating
 * @param {Object} props.fetchErrors - The fetch errors
 * @param {propTypes.error} [props.fetchErrors.showListingsError] - The show listings error
 * @param {propTypes.error} [props.fetchErrors.updateListingError] - The update listing error
 * @param {Function} props.onSubmit - The submit function
 * @param {string} props.saveActionMsg - The save action message
 * @returns {JSX.Element}
 */
export const EditListingPricingAndStockForm = props => (
  <FinalForm
    // User friction #38: starting values are compared by what they hold. The page draws again
    // when its address changes (opening the phone menu adds ?mobilemenu=open), and new but equal
    // starting values used to reset the form and wipe what the seller had typed.
    initialValuesEqual={isEqual}
    {...props}
    mutators={{ ...arrayMutators }}
    render={formRenderProps => {
      const {
        formId = 'EditListingPricingAndStockForm',
        autoFocus,
        className,
        rootClassName,
        disabled,
        ready,
        handleSubmit,
        invalid,
        pristine,
        marketplaceCurrency,
        unitType,
        listingMinimumPriceSubUnits = 0,
        listingType,
        saveActionMsg,
        updated,
        updateInProgress,
        fetchErrors,
        values,
        form,
        showRetail = true,
        showProtector = true,
        showLaterNote = false,
        listingId,
        isLiveListing = false,
        showGraded = false,
        gradedNotes,
      } = formRenderProps;

      const intl = useIntl();
      // CapeSwap money: "Use this price" puts a new price in the field. The price box keeps
      // what it shows to itself, so it is drawn afresh with the new price.
      const [priceBoxKey, setPriceBoxKey] = useState(0);
      const usePrice = newPrice => {
        form.change('price', newPrice);
        setPriceBoxKey(key => key + 1);
      };
      // CapeSwap Price Check (Build 5, PRICE_CHECK): "Price it right" under the price, from
      // the price as it is typed. While the build is on it takes the place of the older 90-day
      // hint under "You receive", so the step shows one range, not two.
      const isPriceCheckOn = usePriceCheckOn();
      const config = useConfiguration();
      const typedPriceCents =
        values.price instanceof Money && values.price.currency === 'USD'
          ? values.price.amount
          : null;
      // CapeSwap New seller limits (22 features, 3): what applies to this seller, if anything
      const sellerLimits = useSellerLimits();
      const priceValidators = getPriceValidators(
        listingMinimumPriceSubUnits,
        marketplaceCurrency,
        intl,
        sellerLimits
      );
      // Note: outdated listings don't have listingType!
      // I.e. listings that are created with previous listing type setup.
      const hasStockManagement = listingType?.stockType === STOCK_MULTIPLE_ITEMS;
      const stockValidator = validators.numberAtLeast(
        intl.formatMessage({ id: 'EditListingPricingAndStockForm.stockIsRequired' }),
        0
      );
      const hasInfiniteStock = STOCK_INFINITE_ITEMS.includes(listingType?.stockType);
      const currentStock = values.stock;

      const classes = classNames(rootClassName || css.root, className);
      const submitReady = (updated && pristine) || ready;
      const submitInProgress = updateInProgress;
      const submitDisabled = invalid || disabled || submitInProgress;
      const { updateListingError, showListingsError, setStockError } = fetchErrors || {};

      const stockErrorMessage = isOldTotalMismatchStockError(setStockError)
        ? intl.formatMessage({ id: 'EditListingPricingAndStockForm.oldStockTotalWasOutOfSync' })
        : intl.formatMessage({ id: 'EditListingPricingAndStockForm.stockUpdateFailed' });

      return (
        <Form onSubmit={handleSubmit} className={classes}>
          {updateListingError ? (
            <p className={css.error}>
              <FormattedMessage id="EditListingPricingAndStockForm.updateFailed" />
            </p>
          ) : null}
          {showListingsError ? (
            <p className={css.error}>
              <FormattedMessage id="EditListingPricingAndStockForm.showListingFailed" />
            </p>
          ) : null}
          {/* CapeSwap trust rebuild (4-1): "4. Professionally graded?", then "5. Price" */}
          {showGraded ? <GradedFields formId={formId} aiNotes={gradedNotes} /> : null}
          {showGraded ? <PriceTitle /> : null}
          <FieldCurrencyInput
            // Drawn afresh when the seller's limits arrive, so the price is checked against them
            key={`${priceBoxKey}-${sellerLimits ? 'limited' : 'open'}`}
            id={`${formId}.price`}
            name="price"
            className={css.input}
            autoFocus={autoFocus || priceBoxKey > 0}
            label={intl.formatMessage(
              { id: 'EditListingPricingAndStockForm.pricePerProduct' },
              { unitType }
            )}
            placeholder={intl.formatMessage({
              id: 'EditListingPricingAndStockForm.priceInputPlaceholder',
            })}
            currencyConfig={appSettings.getCurrencyFormatting(marketplaceCurrency)}
            validate={priceValidators}
          />
          {/* CapeSwap New seller limits (22 features, 3): the kind note before the limit */}
          <SellerLimitsNote
            limits={sellerLimits}
            price={values.price}
            currency={marketplaceCurrency}
            isLive={isLiveListing}
            className={css.safetyNote}
          />
          {/* CapeSwap protection suite 4.2: a new seller's limit on open orders */}
          <SellerCapNote
            price={values.price}
            currency={marketplaceCurrency}
            className={css.safetyNote}
          />
          {/* CapeSwap Too-good-to-be-true check (22 features, 4): "Typo? Retail was $400." */}
          <LowPriceNote
            className={css.safetyNote}
            price={values.price}
            retailPrice={values.firstsRetailPrice}
          />
          {/* CapeSwap Price Check (Build 5, PRICE_CHECK): "Price it right". Nothing while off. */}
          <PriceItRight
            listingId={listingId}
            priceCents={typedPriceCents}
            listingFields={config?.listing?.listingFields}
          />
          {/* CapeSwap money: what buyers pay, CapeSwap's fee and what the seller gets */}
          <div className={css.heroDropMoney}>
            {/* CapeSwap trust rebuild (4-4): "You receive $X", worked out by the server */}
            {isPayoutPreviewOn() && listingId ? (
              <PayoutPreview listingId={listingId} price={values.price} />
            ) : (
              <SellPriceBreakdown price={values.price} />
            )}
            {/* CapeSwap trust rebuild (1-7): "In Very Good, this item sold for $40 to $55 ..."
                Left out while Price Check is on: "Price it right" above has the sales then. */}
            {listingId && !isPriceCheckOn ? <RecentSalesHint listingId={listingId} /> : null}
            <SellFeeNote />
            <SellerProtectionNote />
            <TakeHomeBox formId={formId} currency={marketplaceCurrency} onUsePrice={usePrice} />
          </div>
          {/* CapeSwap Retail Check (3): the original retail price and the release year */}
          {showRetail ? <FirstsPriceFields formId={formId} currency={marketplaceCurrency} /> : null}

          {/* CapeSwap price help (fix #37): Retail Check, CapeSwap sales or the AI's range */}
          <PriceHelp listingId={listingId} values={values} showRetail={showRetail} />

          {/* CapeSwap Add a Protector (13): a protector the buyer can add */}
          {showProtector ? (
            <FirstsProtectorFields formId={formId} currency={marketplaceCurrency} />
          ) : null}

          {/* CapeSwap offers (Build 6, OFFERS): "Allow offers" and the two hidden amounts.
              Nothing while off. */}
          <OfferFields formId={formId} currency={marketplaceCurrency} />

          {/* CapeSwap sealed item protection (Fix 5): "Only sell to trusted buyers", $500 and
              up. Nothing while off. */}
          <TrustedOnlyField formId={formId} />

          {/* CapeSwap anti-scam layer 2: an optional serial number or barcode. Nothing while
              ANTI_SCAM_LOCKED_NUMBERS is off. */}
          <SerialField formId={formId} />

          {/* Quick list (fix #28): both can be added after the listing is live */}
          {showLaterNote ? (
            <p className={css.laterNote}>
              <FormattedMessage id="HeroDrop.quickList.priceLater" />
            </p>
          ) : null}

          <UpdateStockToInfinityCheckboxMaybe
            formId={formId}
            hasInfiniteStock={hasInfiniteStock}
            currentStock={currentStock}
            intl={intl}
          />

          {hasStockManagement ? (
            <FieldTextInput
              className={css.input}
              id={`${formId}.stock`}
              name="stock"
              label={intl.formatMessage({ id: 'EditListingPricingAndStockForm.stockLabel' })}
              placeholder={intl.formatMessage({
                id: 'EditListingPricingAndStockForm.stockPlaceholder',
              })}
              type="number"
              min={0}
              validate={stockValidator}
              onWheel={e => {
                // fix: number input should not change value on scroll
                if (e.target === document.activeElement) {
                  // Prevent the input value change, because we prefer page scrolling
                  e.target.blur();

                  // Refocus immediately, on the next tick (after the current function is done)
                  setTimeout(() => {
                    e.target.focus();
                  }, 0);
                }
              }}
            />
          ) : (
            <Field id="stock" name="stock" type="hidden" className={css.unitTypeHidden}>
              {fieldRenderProps => <input {...fieldRenderProps?.input} />}
            </Field>
          )}
          {setStockError ? <p className={css.error}>{stockErrorMessage}</p> : null}

          <Button
            className={css.submitButton}
            type="submit"
            inProgress={submitInProgress}
            disabled={submitDisabled}
            ready={submitReady}
          >
            {saveActionMsg}
          </Button>
          <MissingFieldsNote show={!submitInProgress && !disabled} />
        </Form>
      );
    }}
  />
);

export default EditListingPricingAndStockForm;
