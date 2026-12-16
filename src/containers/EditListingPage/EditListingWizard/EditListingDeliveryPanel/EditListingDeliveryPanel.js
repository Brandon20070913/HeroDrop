import React, { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

// Import configs and util modules
import { FormattedMessage } from '../../../../util/reactIntl';
import {
  LISTING_STATE_DRAFT,
  STOCK_INFINITE_MULTIPLE_ITEMS,
  STOCK_MULTIPLE_ITEMS,
  propTypes,
} from '../../../../util/types';
import { displayDeliveryPickup, displayDeliveryShipping } from '../../../../util/configHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';

// Import shared components
import { H3, ListingLink } from '../../../../components';

import { useAiFeatures } from '../../../../util/capeswapAi';
import ShippingHelper from '../CapeSwapAi/ShippingHelper';
import PackingGuide from '../../../../components/CapeSwapPackingGuide/PackingGuide';

// Import modules from this directory
import EditListingDeliveryForm from './EditListingDeliveryForm';
// CapeSwap Delivery Heads-Up (9): the shipping box size and weight
import { useFirst } from '../../../../util/capeswapFirsts';
import { useFeature22 } from '../../../../util/capeswapFeatures22';
import {
  pickShipsToValue,
  shipsToInitialValues,
  shipsToUpdate,
} from '../../../../components/CapeSwapShipsTo/ShipsToField';
import {
  firstsBoxInitialValues,
  firstsBoxUpdate,
  helperBoxUpdate,
  helperBoxValues,
  pickBoxValues,
} from '../CapeSwapFirsts/FirstsBoxFields';
// CapeSwap Local pickup (22 features, 9)
import { pickupInitialValues, pickupUpdate } from '../../../../util/capeswapPickup';
import { useNew12 } from '../../../../util/capeswapNew12';
import {
  pickShipsFromValues,
  saveShipsFromDefault,
  shipsFromInitialValues,
  shipsFromUpdate,
} from '../../../../util/capeswapShipsFrom';
import css from './EditListingDeliveryPanel.module.css';

const { Money } = sdkTypes;

const getInitialValues = (props, pickupCodeOn = false) => {
  const { listing, listingTypes, marketplaceCurrency } = props;
  const { geolocation, publicData, price } = listing?.attributes || {};

  const listingType = listing?.attributes?.publicData?.listingType;
  const listingTypeConfig = listingTypes.find(conf => conf.listingType === listingType);
  const displayShipping = displayDeliveryShipping(listingTypeConfig);
  const displayPickup = displayDeliveryPickup(listingTypeConfig);
  const displayMultipleDelivery = displayShipping && displayPickup;

  // Only render current search if full place object is available in the URL params
  // TODO bounds are missing - those need to be queried directly from Google Places
  const locationFieldsPresent = publicData?.location?.address && geolocation;
  const location = publicData?.location || {};
  const { address, building } = location;
  const {
    shippingEnabled,
    pickupEnabled,
    shippingPriceInSubunitsOneItem,
    shippingPriceInSubunitsAdditionalItems,
  } = publicData;
  const deliveryOptions = [];

  if (shippingEnabled || (!displayMultipleDelivery && displayShipping)) {
    deliveryOptions.push('shipping');
  }
  if (pickupEnabled || (!displayMultipleDelivery && displayPickup)) {
    deliveryOptions.push('pickup');
  }
  // CapeSwap Local pickup: a listing with no choice saved yet starts with shipping ticked,
  // as it did before pickup was offered
  if (pickupCodeOn && displayShipping && shippingEnabled == null && pickupEnabled == null) {
    deliveryOptions.push('shipping');
  }

  const currency = price?.currency || marketplaceCurrency;
  const shippingOneItemAsMoney =
    shippingPriceInSubunitsOneItem != null
      ? new Money(shippingPriceInSubunitsOneItem, currency)
      : null;
  const shippingAdditionalItemsAsMoney =
    shippingPriceInSubunitsAdditionalItems != null
      ? new Money(shippingPriceInSubunitsAdditionalItems, currency)
      : null;

  // Initial values for the form
  return {
    building,
    location: locationFieldsPresent
      ? {
          search: address,
          selectedPlace: { address, origin: geolocation },
        }
      : { search: undefined, selectedPlace: undefined },
    deliveryOptions,
    shippingPriceInSubunitsOneItem: shippingOneItemAsMoney,
    shippingPriceInSubunitsAdditionalItems: shippingAdditionalItemsAsMoney,
    ...firstsBoxInitialValues(publicData),
    // CapeSwap Ships to my country (22 features, 12)
    ...shipsToInitialValues(publicData),
    // CapeSwap Local pickup (22 features, 9)
    ...(pickupCodeOn ? pickupInitialValues(listing) : {}),
  };
};

/**
 * The EditListingDeliveryPanel component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {propTypes.ownListing} props.listing - The listing object
 * @param {Array<Object>} props.listingTypes - The active listing types configs
 * @param {string} props.marketplaceCurrency - The marketplace currency (e.g. 'USD')
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {Function} props.onSubmit - The submit function
 * @param {string} props.submitButtonText - The submit button text
 * @param {boolean} props.panelUpdated - Whether the panel is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Object} props.errors - The errors object
 * @returns {JSX.Element}
 */
const EditListingDeliveryPanel = props => {
  // State is needed since LocationAutocompleteInput doesn't have internal state
  // and therefore re-rendering would overwrite the values during XHR call.
  const pickupCodeOn = useFeature22('localPickup');
  // CapeSwap new 12 (4): "Ships from", starting from the listing's or the seller's last one
  const shipsFromOn = useNew12('shipsFrom');
  const currentUser = useSelector(reduxState => reduxState?.user?.currentUser);
  const dispatch = useDispatch();
  const [state, setState] = useState({
    initialValues: {
      ...getInitialValues(props, pickupCodeOn),
      ...(shipsFromOn
        ? shipsFromInitialValues(props.listing?.attributes?.publicData, currentUser)
        : {}),
    },
  });
  // CapeSwap Shipping price helper: the form starts again (keeping what was typed) when the
  // seller uses the suggested price, because the price box only reads its value at the start
  const aiFeatures = useAiFeatures();
  const headsUpOn = useFirst('deliveryHeadsUp');
  const shipsToOn = useFeature22('shipsTo');
  const formApiRef = useRef(null);
  const [formVersion, setFormVersion] = useState(0);
  // The helper's box and weight from "Use this price", saved with the listing (CapeSwap labels
  // start from it when the listing has no box of its own)
  const helperBoxRef = useRef(null);

  const {
    className,
    rootClassName,
    listing,
    listingTypes,
    marketplaceCurrency,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors,
    updatePageTitle: UpdatePageTitle,
    intl,
  } = props;

  const classes = classNames(rootClassName || css.root, className);
  const isPublished = listing?.id && listing?.attributes.state !== LISTING_STATE_DRAFT;
  const priceCurrencyValid = listing?.attributes?.price?.currency === marketplaceCurrency;
  const listingType = listing?.attributes?.publicData?.listingType;
  const listingTypeConfig = listingTypes.find(conf => conf.listingType === listingType);
  const allowOrdersOfMultipleItems = [STOCK_MULTIPLE_ITEMS, STOCK_INFINITE_MULTIPLE_ITEMS].includes(
    listingTypeConfig?.stockType
  );

  const panelHeadingProps = isPublished
    ? {
        id: 'EditListingDeliveryPanel.title',
        values: { listingTitle: <ListingLink listing={listing} />, lineBreak: <br /> },
        messageProps: { listingTitle: listing.attributes.title },
      }
    : {
        id: 'EditListingDeliveryPanel.createListingTitle',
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
      {priceCurrencyValid &&
      aiFeatures.shippingHelper &&
      marketplaceCurrency === 'USD' &&
      displayDeliveryShipping(listingTypeConfig) ? (
        <ShippingHelper
          listing={listing}
          onApply={(cents, parcel) => {
            const current = formApiRef.current?.getState()?.values || state.initialValues;
            const deliveryOptions = [...new Set([...(current.deliveryOptions || []), 'shipping'])];
            // The helper's box size and weight fill "Shipping box size and weight" when it's
            // still blank (the label box reads it later)
            const boxValues = headsUpOn ? helperBoxValues(current, parcel) : null;
            helperBoxRef.current = parcel || null;
            setState({
              initialValues: {
                ...current,
                deliveryOptions,
                shippingPriceInSubunitsOneItem: new Money(cents, marketplaceCurrency),
                ...(boxValues || {}),
              },
            });
            setFormVersion(v => v + 1);
            return !!boxValues;
          }}
        />
      ) : null}
      {displayDeliveryShipping(listingTypeConfig) ? <PackingGuide listing={listing} /> : null}
      {priceCurrencyValid ? (
        <EditListingDeliveryForm
          key={`delivery-${formVersion}`}
          formApiRef={formApiRef}
          className={css.form}
          initialValues={state.initialValues}
          onSubmit={values => {
            const {
              building = '',
              location,
              shippingPriceInSubunitsOneItem,
              shippingPriceInSubunitsAdditionalItems,
              deliveryOptions,
            } = values;

            const shippingEnabled = deliveryOptions.includes('shipping');
            const pickupEnabled = deliveryOptions.includes('pickup');
            const address = location?.selectedPlace?.address || null;
            const origin = location?.selectedPlace?.origin || null;

            // CapeSwap Local pickup (22 features, 9): a public area and a private address
            // in place of the template's public address
            const codePickup = pickupCodeOn ? pickupUpdate(values, pickupEnabled) : null;
            const pickupDataMaybe = codePickup
              ? codePickup.publicData
              : pickupEnabled && address
              ? { location: { address, building } }
              : {};

            const shippingDataMaybe =
              shippingEnabled && shippingPriceInSubunitsOneItem != null
                ? {
                    // Note: we only save the "amount" because currency should not differ from listing's price.
                    // Money is always dealt in subunits (e.g. cents) to avoid float calculations.
                    shippingPriceInSubunitsOneItem: shippingPriceInSubunitsOneItem.amount,
                    shippingPriceInSubunitsAdditionalItems:
                      shippingPriceInSubunitsAdditionalItems?.amount,
                  }
                : {};

            const shipsFromChange = shipsFromUpdate(values, shipsFromOn, shippingEnabled);
            if (shipsFromChange.shipsFrom) {
              dispatch(saveShipsFromDefault(shipsFromChange.shipsFrom));
            }

            // New values for listing attributes
            const updateValues = {
              geolocation: origin,
              publicData: {
                pickupEnabled,
                ...pickupDataMaybe,
                shippingEnabled,
                ...shippingDataMaybe,
                // CapeSwap Delivery Heads-Up (9)
                ...firstsBoxUpdate(values, headsUpOn, shippingEnabled),
                // CapeSwap Ships to my country (12)
                ...shipsToUpdate(values, shipsToOn, shippingEnabled),
                // CapeSwap new 12 (4): Ships from
                ...shipsFromChange,
                // CapeSwap labels: the Shipping price helper's box for this listing
                ...helperBoxUpdate(helperBoxRef.current, shippingEnabled),
              },
              ...(codePickup ? { privateData: codePickup.privateData } : {}),
            };

            // Save the initialValues to state
            // LocationAutocompleteInput doesn't have internal state
            // and therefore re-rendering would overwrite the values during XHR call.
            setState({
              initialValues: {
                building,
                location: { search: address, selectedPlace: { address, origin } },
                shippingPriceInSubunitsOneItem,
                shippingPriceInSubunitsAdditionalItems,
                deliveryOptions,
                ...pickBoxValues(values),
                ...pickShipsToValue(values),
                ...(shipsFromOn ? pickShipsFromValues(values) : {}),
                ...(pickupCodeOn
                  ? { pickupArea: values.pickupArea, pickupAddress: values.pickupAddress }
                  : {}),
              },
            });
            onSubmit(updateValues);
          }}
          listingTypeConfig={listingTypeConfig}
          pickupCodeOn={pickupCodeOn}
          marketplaceCurrency={marketplaceCurrency}
          allowOrdersOfMultipleItems={allowOrdersOfMultipleItems}
          saveActionMsg={submitButtonText}
          disabled={disabled}
          ready={ready}
          updated={panelUpdated}
          updateInProgress={updateInProgress}
          fetchErrors={errors}
          autoFocus
        />
      ) : (
        <div className={css.priceCurrencyInvalid}>
          <FormattedMessage
            id="EditListingPricingPanel.listingPriceCurrencyInvalid"
            values={{ marketplaceCurrency }}
          />
        </div>
      )}
    </main>
  );
};

export default EditListingDeliveryPanel;
