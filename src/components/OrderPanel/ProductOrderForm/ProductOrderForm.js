import React, { useEffect, useState } from 'react';
import { Field, Form as FinalForm, FormSpy } from 'react-final-form';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { numberAtLeast, required } from '../../../util/validators';
import { PURCHASE_PROCESS_NAME } from '../../../transactions/transaction';
import configCapeSwapTrust from '../../../config/configCapeSwapTrust';

import {
  Form,
  FieldSelect,
  FieldTextInput,
  InlineTextButton,
  PrimaryButton,
  H3,
  H6,
} from '../../../components';

import EstimatedCustomerBreakdownMaybe from '../EstimatedCustomerBreakdownMaybe';
import { useProtectorWords } from '../../CapeSwapFirsts/ProtectorChoice';

import { PickupChoiceNote } from '../../CapeSwapPickup/PickupNotes';

import FetchLineItemsError from '../FetchLineItemsError/FetchLineItemsError.js';
import BuyingClosedNote from '../../CapeSwapLaunchMode/BuyingClosedNote';
import { useBuyingClosed } from '../../../util/capeswapLaunchMode';

import css from './ProductOrderForm.module.css';

// Browsers can't render huge number of select options.
// (stock is shown inside select element)
// Note: input element could allow ordering bigger quantities
const MAX_QUANTITY_FOR_DROPDOWN = 100;

const handleFetchLineItems = ({
  quantity,
  deliveryMethod,
  protector,
  displayDeliveryMethod,
  listingId,
  isOwnListing,
  fetchLineItemsInProgress,
  onFetchTransactionLineItems,
  heartsPrice,
}) => {
  const stockReservationQuantity = Number.parseInt(quantity, 10);
  const deliveryMethodMaybe = deliveryMethod ? { deliveryMethod } : {};
  const isBrowser = typeof window !== 'undefined';
  if (
    isBrowser &&
    stockReservationQuantity &&
    (!displayDeliveryMethod || deliveryMethod) &&
    !fetchLineItemsInProgress
  ) {
    onFetchTransactionLineItems({
      // CapeSwap Add a Protector (13): the server prices the protector from the listing
      orderData: {
        stockReservationQuantity,
        ...deliveryMethodMaybe,
        ...(protector === true ? { protector: true } : {}),
        // CapeSwap offers (Build 6): the seller's private price for Hearts. The server looks
        // up the price and checks that this buyer hearted the item.
        ...(heartsPrice === true ? { capeswapHeartsPrice: true } : {}),
      },
      listingId,
      isOwnListing,
    });
  }
};

const DeliveryMethodMaybe = props => {
  const {
    displayDeliveryMethod,
    hasMultipleDeliveryMethods,
    deliveryMethod,
    hasStock,
    formId,
    intl,
    sectionHeadingAs,
  } = props;
  const showDeliveryMethodSelector = displayDeliveryMethod && hasMultipleDeliveryMethods;
  const showSingleDeliveryMethod = displayDeliveryMethod && deliveryMethod;
  return !hasStock ? null : showDeliveryMethodSelector ? (
    <>
      <FieldSelect
        id={`${formId}.deliveryMethod`}
        className={css.deliveryField}
        name="deliveryMethod"
        label={intl.formatMessage({ id: 'ProductOrderForm.deliveryMethodLabel' })}
        validate={required(intl.formatMessage({ id: 'ProductOrderForm.deliveryMethodRequired' }))}
      >
        <option disabled value="">
          {intl.formatMessage({ id: 'ProductOrderForm.selectDeliveryMethodOption' })}
        </option>
        <option value={'pickup'}>
          {intl.formatMessage({ id: 'ProductOrderForm.pickupOption' })}
        </option>
        <option value={'shipping'}>
          {intl.formatMessage({ id: 'ProductOrderForm.shippingOption' })}
        </option>
      </FieldSelect>
      {/* CapeSwap Local pickup (22 features, 9): "Meet in a busy public place." */}
      {deliveryMethod === 'pickup' ? <PickupChoiceNote /> : null}
    </>
  ) : showSingleDeliveryMethod ? (
    <div className={css.deliveryField}>
      <H3 as={sectionHeadingAs} rootClassName={css.singleDeliveryMethodLabel}>
        {intl.formatMessage({ id: 'ProductOrderForm.deliveryMethodLabel' })}
      </H3>
      <p className={css.singleDeliveryMethodSelected}>
        {deliveryMethod === 'shipping'
          ? intl.formatMessage({ id: 'ProductOrderForm.shippingOption' })
          : intl.formatMessage({ id: 'ProductOrderForm.pickupOption' })}
      </p>
      {deliveryMethod === 'pickup' ? <PickupChoiceNote /> : null}
      <FieldTextInput
        id={`${formId}.deliveryMethod`}
        className={css.deliveryField}
        name="deliveryMethod"
        type="hidden"
      />
    </div>
  ) : (
    <FieldTextInput
      id={`${formId}.deliveryMethod`}
      className={css.deliveryField}
      name="deliveryMethod"
      type="hidden"
    />
  );
};

/**
 * CapeSwap Add a Protector (13): "+ $4.00 Pop protector, shipped with it." The order form's
 * value "protector" goes with the order to checkout.
 */
const ProtectorField = props => {
  const { formId, offer } = props;
  const words = useProtectorWords(offer);
  const id = `${formId}.protector`;
  return words ? (
    <Field name="protector" type="checkbox">
      {({ input }) => (
        <label className={css.protectorField} htmlFor={id}>
          <input id={id} {...input} />
          <span>{words}</span>
        </label>
      )}
    </Field>
  ) : null;
};

const renderForm = formRenderProps => {
  const [mounted, setMounted] = useState(false);
  const {
    // FormRenderProps from final-form
    handleSubmit,
    form: formApi,

    // Custom props passed to the form component
    intl,
    formId,
    currentStock,
    allowOrdersOfMultipleItems,
    hasMultipleDeliveryMethods,
    displayDeliveryMethod,
    listingId,
    isOwnListing,
    onFetchTransactionLineItems,
    onContactUser,
    lineItems,
    fetchLineItemsInProgress,
    fetchLineItemsError,
    price,
    payoutDetailsWarning,
    marketplaceName,
    values,
    sectionHeadingAs = 'h3',
    protectorOffer,
    shipsToLine,
    heartsPrice = false,
    onHold = false,
  } = formRenderProps;

  // Note: don't add custom logic before useEffect
  useEffect(() => {
    setMounted(true);

    // Side-effect: fetch line-items after mounting if possible
    const { quantity, deliveryMethod, protector } = values;
    if (quantity && !formRenderProps.hasMultipleDeliveryMethods) {
      handleFetchLineItems({
        quantity,
        deliveryMethod,
        protector,
        displayDeliveryMethod,
        listingId,
        isOwnListing,
        fetchLineItemsInProgress,
        onFetchTransactionLineItems,
        heartsPrice,
      });
    }
  }, []);

  // CapeSwap offers (Build 6): the private price for Hearts is known a moment after the page
  // is drawn. The total is then asked again, at that price.
  useEffect(() => {
    const { quantity, deliveryMethod, protector } = values;
    if (mounted && quantity) {
      handleFetchLineItems({
        quantity,
        deliveryMethod,
        protector,
        listingId,
        isOwnListing,
        fetchLineItemsInProgress: false,
        onFetchTransactionLineItems,
        heartsPrice,
      });
    }
  }, [heartsPrice]);

  // If form values change, update line-items for the order breakdown
  const handleOnChange = formValues => {
    const { quantity, deliveryMethod, protector } = formValues.values;
    if (mounted) {
      handleFetchLineItems({
        quantity,
        deliveryMethod,
        protector,
        listingId,
        isOwnListing,
        fetchLineItemsInProgress,
        onFetchTransactionLineItems,
        heartsPrice,
      });
    }
  };

  // In case quantity and deliveryMethod are missing focus on that select-input.
  // Otherwise continue with the default handleSubmit function.
  const handleFormSubmit = e => {
    const { quantity, deliveryMethod } = values || {};
    if (!quantity || quantity < 1) {
      e.preventDefault();
      // Blur event will show validator message
      formApi.blur('quantity');
      formApi.focus('quantity');
    } else if (displayDeliveryMethod && !deliveryMethod) {
      e.preventDefault();
      // Blur event will show validator message
      formApi.blur('deliveryMethod');
      formApi.focus('deliveryMethod');
    } else {
      handleSubmit(e);
    }
  };

  const breakdownData = {};
  // CapeSwap trust rebuild (1-3): the listing page shows the total under the price, with the
  // breakdown a click away, so the form leaves its own out
  const showBreakdown =
    !configCapeSwapTrust.switches?.totalLine &&
    breakdownData &&
    lineItems &&
    !fetchLineItemsInProgress &&
    !fetchLineItemsError;

  const showContactUser = typeof onContactUser === 'function';

  const onClickContactUser = e => {
    e.preventDefault();
    onContactUser();
  };

  const contactSellerLink = (
    <InlineTextButton onClick={onClickContactUser}>
      <FormattedMessage id="ProductOrderForm.finePrintNoStockLinkText" />
    </InlineTextButton>
  );
  const quantityRequiredMsg = intl.formatMessage({ id: 'ProductOrderForm.quantityRequired' });

  // Listing is out of stock if currentStock is zero.
  // Undefined/null stock means that stock has never been set.
  const hasNoStockLeft = typeof currentStock != null && currentStock === 0;
  const hasStock = currentStock && currentStock > 0;
  const hasOneItemLeft = currentStock === 1;
  const selectableStock =
    currentStock > MAX_QUANTITY_FOR_DROPDOWN ? MAX_QUANTITY_FOR_DROPDOWN : currentStock;
  const quantities = hasStock ? [...Array(selectableStock).keys()].map(i => i + 1) : [];

  const submitInProgress = fetchLineItemsInProgress;
  const submitDisabled = !hasStock;
  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed, the Buy button is a note
  const buyingClosed = useBuyingClosed();
  const showBuyingClosed = buyingClosed && hasStock && !isOwnListing;

  return (
    <Form onSubmit={handleFormSubmit}>
      <FormSpy subscription={{ values: true }} onChange={handleOnChange} />
      {hasNoStockLeft ? null : hasOneItemLeft || !allowOrdersOfMultipleItems ? (
        <FieldTextInput
          id={`${formId}.quantity`}
          className={css.quantityField}
          name="quantity"
          type="hidden"
          validate={numberAtLeast(quantityRequiredMsg, 1)}
        />
      ) : (
        <FieldSelect
          id={`${formId}.quantity`}
          className={css.quantityField}
          name="quantity"
          disabled={!hasStock}
          label={intl.formatMessage({ id: 'ProductOrderForm.quantityLabel' })}
          validate={numberAtLeast(quantityRequiredMsg, 1)}
        >
          <option disabled value="">
            {intl.formatMessage({ id: 'ProductOrderForm.selectQuantityOption' })}
          </option>
          {quantities.map(quantity => (
            <option key={quantity} value={quantity}>
              {intl.formatMessage({ id: 'ProductOrderForm.quantityOption' }, { quantity })}
            </option>
          ))}
        </FieldSelect>
      )}

      <DeliveryMethodMaybe
        displayDeliveryMethod={displayDeliveryMethod}
        hasMultipleDeliveryMethods={hasMultipleDeliveryMethods}
        deliveryMethod={values?.deliveryMethod}
        hasStock={hasStock}
        formId={formId}
        intl={intl}
        sectionHeadingAs={sectionHeadingAs}
      />

      {protectorOffer && hasStock ? (
        <ProtectorField formId={formId} offer={protectorOffer} />
      ) : null}

      {showBreakdown ? (
        <div className={css.breakdownWrapper}>
          <H6 as={sectionHeadingAs} className={css.bookingBreakdownTitle}>
            <FormattedMessage id="ProductOrderForm.breakdownTitle" />
          </H6>
          <hr className={css.totalDivider} />
          <EstimatedCustomerBreakdownMaybe
            breakdownData={breakdownData}
            lineItems={lineItems}
            currency={price.currency}
            marketplaceName={marketplaceName}
            processName={PURCHASE_PROCESS_NAME}
            protectorType={protectorOffer?.type}
          />
        </div>
      ) : null}

      <FetchLineItemsError error={fetchLineItemsError} />

      {/* CapeSwap launch basics, Build 1: where the item ships, right above the Buy button */}
      {shipsToLine && hasStock ? <p className={css.shipsToLine}>{shipsToLine}</p> : null}

      {showBuyingClosed ? (
        <div className={css.submitButton}>
          <BuyingClosedNote place="item" />
        </div>
      ) : (
        <div className={css.submitButton}>
          <PrimaryButton type="submit" inProgress={submitInProgress} disabled={submitDisabled}>
            {hasStock ? (
              <FormattedMessage id="ProductOrderForm.ctaButton" />
            ) : onHold ? (
              // CapeSwap offers (Build 6): held for a buyer whose offer was accepted
              <FormattedMessage id="HeroDrop.offers.onHold" />
            ) : (
              // User friction #22: "Sold out" instead of "Out of stock"
              <FormattedMessage id="HeroDrop.item.soldOutButton" />
            )}
          </PrimaryButton>
        </div>
      )}
      <p className={css.finePrint}>
        {payoutDetailsWarning ? (
          payoutDetailsWarning
        ) : showBuyingClosed ? null : hasStock && isOwnListing ? (
          <FormattedMessage id="ProductOrderForm.ownListing" />
        ) : hasStock ? (
          <FormattedMessage id="ProductOrderForm.finePrint" />
        ) : showContactUser ? (
          <FormattedMessage id="ProductOrderForm.finePrintNoStock" values={{ contactSellerLink }} />
        ) : null}
      </p>
    </Form>
  );
};

/**
 * A form for ordering a product.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} props.marketplaceName - The name of the marketplace
 * @param {string} props.formId - The ID of the form
 * @param {Function} props.onSubmit - The function to handle the form submission
 * @param {propTypes.uuid} props.listingId - The ID of the listing
 * @param {propTypes.money} props.price - The price of the listing
 * @param {number} props.currentStock - The current stock of the listing
 * @param {boolean} props.isOwnListing - Whether the listing is owned by the current user
 * @param {boolean} props.pickupEnabled - Whether pickup is enabled
 * @param {boolean} props.shippingEnabled - Whether shipping is enabled
 * @param {boolean} props.displayDeliveryMethod - Whether the delivery method is displayed
 * @param {Object} props.lineItems - The line items
 * @param {Function} props.onFetchTransactionLineItems - The function to fetch the transaction line items
 * @param {boolean} props.fetchLineItemsInProgress - Whether the line items are being fetched
 * @param {propTypes.error} props.fetchLineItemsError - The error for fetching the line items
 * @param {Function} props.onContactUser - The function to contact the user
 * @param {'h2'|'h3'} [props.sectionHeadingAs='h3'] - Semantic heading level for form section titles
 * @param {string?} [props.shipsToLine] - CapeSwap launch basics, Build 1: "Ships to: ...", shown
 *   right above the Buy button (null while the build is off or the item isn't shipped)
 * @param {Object?} [props.protectorOffer] - CapeSwap Add a Protector (13): { type, price } the
 *   listing offers, from useProtectorOffer (null while off or when it offers none)
 * @returns {JSX.Element}
 */
const ProductOrderForm = props => {
  const intl = useIntl();
  const {
    price,
    currentStock,
    pickupEnabled,
    shippingEnabled,
    displayDeliveryMethod,
    allowOrdersOfMultipleItems,
  } = props;

  // Should not happen for listings that go through EditListingWizard.
  // However, this might happen for imported listings.
  if (displayDeliveryMethod && !pickupEnabled && !shippingEnabled) {
    return (
      <p className={css.error}>
        <FormattedMessage id="ProductOrderForm.noDeliveryMethodSet" />
      </p>
    );
  }

  const hasOneItemLeft = currentStock && currentStock === 1;
  const hasOneItemMode = !allowOrdersOfMultipleItems && currentStock > 0;
  const quantityMaybe = hasOneItemLeft || hasOneItemMode ? { quantity: '1' } : {};
  const deliveryMethodMaybe =
    shippingEnabled && !pickupEnabled
      ? { deliveryMethod: 'shipping' }
      : !shippingEnabled && pickupEnabled
      ? { deliveryMethod: 'pickup' }
      : !shippingEnabled && !pickupEnabled
      ? { deliveryMethod: 'none' }
      : {};
  const hasMultipleDeliveryMethods = pickupEnabled && shippingEnabled;
  const initialValues = { ...quantityMaybe, ...deliveryMethodMaybe };

  return (
    <FinalForm
      initialValues={initialValues}
      hasMultipleDeliveryMethods={hasMultipleDeliveryMethods}
      displayDeliveryMethod={displayDeliveryMethod}
      {...props}
      // CapeSwap offers (Build 6): the order says it uses the private price for Hearts
      onSubmit={(values, ...rest) =>
        props.onSubmit(
          props.heartsPrice === true ? { ...values, capeswapHeartsPrice: true } : values,
          ...rest
        )
      }
      intl={intl}
      render={renderForm}
    />
  );
};

export default ProductOrderForm;
