import React, { Component } from 'react';
import classNames from 'classnames';

import { FormattedMessage, injectIntl, intlShape } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { userDisplayNameAsString } from '../../../util/data';
import { createSlug } from '../../../util/urlHelpers';
import { displayPrice } from '../../../util/configHelpers';

import { AvatarLarge, NamedLink, UserBadges, UserDisplayName } from '../../../components';

import { stateDataShape } from '../TransactionPage.stateData';
// These are internal components that make this file more readable.
import BreakdownMaybe from './BreakdownMaybe';
import DetailCardHeadingsMaybe from './DetailCardHeadingsMaybe';
import DetailCardImage from './DetailCardImage';
import DeliveryInfoMaybe from './DeliveryInfoMaybe';
import PickupPanel from './PickupPanel';
import BookingLocationMaybe from './BookingLocationMaybe';
import FeedSection from './FeedSection';
import DiminishedActionButtonMaybe from './DiminishedActionButtonMaybe';
import PanelHeading, { shipPromiseDaysOf, shipWithinDaysOf } from './PanelHeading';
import ReportWindow from './ReportWindow';
import PayoutDate from './PayoutDate';
import PackingGuide from '../../../components/CapeSwapPackingGuide/PackingGuide';
import ShipHelp from '../../../components/CapeSwapShipHelp/ShipHelp';
import LabelCard from '../../../components/CapeSwapLabels/LabelCard';
import LabelTracking from '../../../components/CapeSwapLabels/LabelTracking';
import labelsCore from '../../../util/capeswapLabelsCore';
import ReturnFingerprint from '../../../components/CapeSwapFirsts/ReturnFingerprint';
import ShipAfterNote from '../../../components/CapeSwapFirsts/ShipAfterNote';
import OneMoreDay from '../../../components/CapeSwapSellerReliability/OneMoreDay';
import ShipPhotoProof from '../../../components/CapeSwapSellerReliability/ShipPhotoProof';
import DisputePhotos from '../../../components/CapeSwapNew12/DisputePhotos';
// CapeSwap Send as a gift (22 features, 10)
import GiftNote from '../../../components/CapeSwapGift/GiftNote';
import WeatherAlert from '../../../components/CapeSwapFirsts/WeatherAlert';
import PackingScore from '../../../components/CapeSwapFirsts/PackingScore';
import { SellThisAgain } from '../../../components/CapeSwapFirsts/CapeSwapHistory';
import { ShelfCardLink } from '../../../components/CapeSwapFirsts/ShelfCard';
import BlockedChatGate from '../../../components/CapeSwapSafety/BlockedChatGate';
// CapeSwap Shelf shot reviews (22 features, 22)
import ShelfShotsPanel from '../../../components/CapeSwapShelfShots/ShelfShotsPanel';
import ReportBlock from '../../../components/CapeSwapSafety/ReportBlock';
import { BuyerBadgeCard } from '../../../components/CapeSwapSellerTrust/BuyerBadges';

import css from './TransactionPanel.module.css';

// Helper function to get display names for different roles
const displayNames = (currentUser, provider, customer, intl) => {
  const authorDisplayName = <UserDisplayName user={provider} intl={intl} />;
  const customerDisplayName = <UserDisplayName user={customer} intl={intl} />;

  let otherUserDisplayName = '';
  let otherUserDisplayNameString = '';
  const currentUserIsCustomer =
    currentUser.id && customer?.id && currentUser.id.uuid === customer?.id?.uuid;
  const currentUserIsProvider =
    currentUser.id && provider?.id && currentUser.id.uuid === provider?.id?.uuid;

  if (currentUserIsCustomer) {
    otherUserDisplayName = authorDisplayName;
    otherUserDisplayNameString = userDisplayNameAsString(provider, '');
  } else if (currentUserIsProvider) {
    otherUserDisplayName = customerDisplayName;
    otherUserDisplayNameString = userDisplayNameAsString(customer, '');
  }

  return {
    authorDisplayName,
    customerDisplayName,
    otherUserDisplayName,
    otherUserDisplayNameString,
  };
};

const allowShowingExtraInfo = (showExtraInfo, transactionPartyInfo) => {
  const {
    isCustomer,
    isCustomerBanned,
    isCustomerDeleted,
    isProvider,
    isProviderBanned,
    isProviderDeleted,
  } = transactionPartyInfo;
  return (
    !!showExtraInfo &&
    ((isProvider && !isCustomerBanned && !isCustomerDeleted) ||
      (isCustomer && !isProviderBanned && !isProviderDeleted))
  );
};

/**
 * Transaction panel
 *
 * @component
 * @param {Object} props - The props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {string} props.transactionRole - The transaction role
 * @param {propTypes.listing} props.listing - The listing
 * @param {propTypes.user} props.customer - The customer
 * @param {propTypes.user} props.provider - The provider
 * @param {boolean} props.hasTransitions - Whether the transitions are shown
 * @param {propTypes.uuid} props.transactionId - The transaction id
 * @param {Object} props.transactionMetadata - CapeSwap: the transaction's metadata (Return Fingerprint)
 * @param {Array<Object>?} props.lineItems - CapeSwap seller reliability, Build 3: the order's line items
 * @param {Array<propTypes.message>)} props.messages - The messages
 * @param {boolean} props.savePaymentMethodFailed - Whether the save payment method failed
 * @param {propTypes.error} props.fetchMessagesError - The fetch messages error
 * @param {Function} props.onOpenDisputeModal - The on open dispute modal function
 * @param {React.ReactNode} props.sendMessageForm - Pre-rendered SendMessageForm (or null when messaging is not allowed)
 * @param {'unpaid'|'expired'|null} props.chatClosedReason - User friction X3: why there is no chat box on an order that was never paid
 * @param {Function?} props.onSendTracking - CapeSwap (fix #31): sends a tracking number message (null when messaging is not allowed)
 * @param {boolean?} props.sendTrackingInProgress - CapeSwap (fix #31)
 * @param {stateDataShape} props.stateData - The state data
 * @param {boolean} props.showBookingLocation - Whether the booking location is shown
 * @param {React.ReactNode} props.activityFeed - The activity feed
 * @param {Function} props.actionButtons - The action buttons function
 * @param {React.ReactNode} props.orderBreakdown - The order breakdown
 * @param {React.ReactNode} props.orderPanel - The order panel
 * @param {object} props.config - The config
 * @param {intlShape} props.intl - The intl
 * @returns {JSX.Element} The TransactionPanel component
 */
export class TransactionPanelComponent extends Component {
  render() {
    const {
      rootClassName,
      className,
      currentUser,
      transactionRole,
      listing,
      customer,
      provider,
      transitions,
      processName,
      protectedData,
      marketplaceName,
      messages,
      savePaymentMethodFailed = false,
      fetchMessagesError,
      onOpenDisputeModal,
      onOpenReportModal,
      showListingImage,
      intl,
      stateData = {},
      showBookingLocation = false,
      requestQuote,
      offer,
      fileAttachments,
      activityFeed,
      actionButtons,
      isInquiryProcess,
      orderBreakdown,
      orderPanel,
      config,
      hasViewingRights,
      transactionFieldsComponent,
      sendMessageForm,
      chatClosedReason = null,
      onSendTracking = null,
      sendTrackingInProgress = false,
      // CapeSwap Return Fingerprint (16)
      transactionId,
      transactionMetadata,
      // CapeSwap launch basics, Build 5
      processVersion,
      // CapeSwap seller reliability, Build 3
      lineItems = null,
      // CapeSwap labels: "I've shipped this order" opens the "Mark as shipped" window
      shipsWithTracking = false,
      // CapeSwap sealed item protection: box photos, the return steps, the buyer's record
      sealedProtection = null,
      shipsOnLabelOnly = false,
    } = this.props;

    const hasTransitions = transitions.length > 0;
    const isCustomer = transactionRole === 'customer';
    const isProvider = transactionRole === 'provider';
    // CapeSwap Block and report (22 features, 5): the other person in this order
    const otherUserId = isCustomer ? provider?.id?.uuid : isProvider ? customer?.id?.uuid : null;

    const listingDeleted = !!listing?.attributes?.deleted;
    const isCustomerBanned = !!customer?.attributes?.banned;
    const isCustomerDeleted = !!customer?.attributes?.deleted;
    const isProviderBanned = !!provider?.attributes?.banned;
    const isProviderDeleted = !!provider?.attributes?.deleted;

    const transactionPartyInfo = {
      isCustomer,
      isCustomerBanned,
      isCustomerDeleted,
      isProvider,
      isProviderBanned,
      isProviderDeleted,
    };

    const { authorDisplayName, customerDisplayName, otherUserDisplayNameString } = displayNames(
      currentUser,
      provider,
      customer,
      intl
    );

    const deletedListingTitle = intl.formatMessage({
      id: 'TransactionPanel.deletedListingTitle',
    });

    const listingTitle = listingDeleted ? deletedListingTitle : listing?.attributes?.title;
    const firstImage = listing?.images?.length > 0 ? listing?.images[0] : null;

    const listingType = listing?.attributes?.publicData?.listingType;
    const listingTypeConfigs = config.listing.listingTypes;
    const listingTypeConfig = listingTypeConfigs.find(conf => conf.listingType === listingType);
    const showPrice = isInquiryProcess && displayPrice(listingTypeConfig);
    const showBreakDown = stateData.showBreakDown !== false; // NOTE: undefined defaults to true due to historical reasons.

    // Only show order panel for users who have listing viewing rights, otherwise
    // show the detail card heading.
    const showOrderPanel = stateData.showOrderPanel && hasViewingRights;
    const showDetailCardHeadings = stateData.showDetailCardHeadings || !hasViewingRights;

    const deliveryMethod = protectedData?.deliveryMethod || 'none';
    // The days a paid order has to ship in (the rule), and the seller's own shorter promise
    const shipWithinDays = shipWithinDaysOf({
      processName: stateData.processName,
      processState: stateData.processState,
      deliveryMethod,
      protectedData,
      metadata: transactionMetadata,
    });
    const priceVariantName = protectedData?.priceVariantName;

    const classes = classNames(rootClassName || css.root, className);

    const showDiminishedButton = stateData.showDispute || stateData.showReport;
    const onOpenDiminishedModal = stateData.showReport ? onOpenReportModal : onOpenDisputeModal;
    const diminishedButtonMessage = stateData.showReport ? (
      <FormattedMessage id="TransactionPanel.reportOrder" />
    ) : (
      <FormattedMessage id="TransactionPanel.disputeOrder" />
    );

    return (
      <div className={classes}>
        <div className={css.container}>
          <div className={css.txInfo}>
            <DetailCardImage
              rootClassName={css.imageWrapperMobile}
              avatarWrapperClassName={css.avatarWrapperMobile}
              listingTitle={listingTitle}
              image={firstImage}
              provider={provider}
              isCustomer={isCustomer}
              showListingImage={showListingImage}
              listingImageConfig={config.layout.listingImage}
            />
            {isProvider ? (
              <div className={css.avatarWrapperProviderDesktop}>
                <AvatarLarge user={customer} className={css.avatarDesktop} />
              </div>
            ) : null}

            <PanelHeading
              processName={stateData.processName}
              processState={stateData.processState}
              showExtraInfo={allowShowingExtraInfo(stateData.showExtraInfo, transactionPartyInfo)}
              showPriceOnMobile={showPrice}
              price={listing?.attributes?.price}
              intl={intl}
              deliveryMethod={deliveryMethod}
              isPendingPayment={!!stateData.isPendingPayment}
              transactionRole={transactionRole}
              providerName={
                // HeroDrop: the Trusted Seller badge right after the seller's name
                <>
                  {authorDisplayName}
                  <UserBadges
                    className={css.sellerBadge}
                    user={provider}
                    size="inbox"
                    showPremium={false}
                  />
                </>
              }
              customerName={customerDisplayName}
              marketplaceName={marketplaceName}
              listingId={listing?.id?.uuid}
              listingTitle={listingTitle}
              listingDeleted={listingDeleted}
              orderId={transactionId?.uuid}
              shipWithinDays={shipWithinDays}
              shipPromiseDays={shipPromiseDaysOf(provider, shipWithinDays)}
            />

            {/* Trust rebuild 6-2: the seller sees the buyer badges the buyer holds */}
            {isProvider ? <BuyerBadgeCard user={customer} /> : null}
            {sealedProtection}

            {requestQuote}
            {offer}
            {transactionFieldsComponent}
            {fileAttachments}

            {!isInquiryProcess ? (
              <div className={css.orderDetails}>
                <div className={css.orderDetailsMobileSection}>
                  {showBreakDown ? (
                    <BreakdownMaybe
                      orderBreakdown={orderBreakdown}
                      processName={stateData.processName}
                      priceVariantName={priceVariantName}
                    />
                  ) : null}
                  <DiminishedActionButtonMaybe
                    id="mobile_disputeOrderButton"
                    showButton={showDiminishedButton}
                    onOpenModal={onOpenDiminishedModal}
                    buttonMessage={diminishedButtonMessage}
                  />
                </div>

                {savePaymentMethodFailed ? (
                  <p className={css.genericError}>
                    <FormattedMessage
                      id="TransactionPanel.savePaymentMethodFailed"
                      values={{
                        paymentMethodsPageLink: (
                          <NamedLink name="PaymentMethodsPage">
                            <FormattedMessage id="TransactionPanel.paymentMethodsPageLink" />
                          </NamedLink>
                        ),
                      }}
                    />
                  </p>
                ) : null}
                <DeliveryInfoMaybe
                  className={css.deliveryInfoSection}
                  protectedData={protectedData}
                  listing={listing}
                  locale={config.localization.locale}
                />
                <BookingLocationMaybe
                  className={css.deliveryInfoSection}
                  listing={listing}
                  showBookingLocation={showBookingLocation}
                />
              </div>
            ) : null}
            {deliveryMethod === 'pickup' ? (
              // CapeSwap Local pickup (22 features, 9): the address, the buyer's handoff code
              // and the seller's code box
              <PickupPanel
                transactionId={transactionId?.uuid}
                transactionRole={transactionRole}
                lastTransition={transitions?.[transitions.length - 1]?.transition}
              />
            ) : null}
            {stateData.processState === 'purchased' && deliveryMethod === 'shipping' ? (
              // CapeSwap Pick Your Arrival (12): "Buyer asked you to ship after Mon, Dec 21."
              <ShipAfterNote
                protectedData={protectedData}
                transactionRole={transactionRole}
                metadata={transactionMetadata}
              />
            ) : null}
            {stateData.processState === 'purchased' && deliveryMethod === 'shipping' ? (
              // CapeSwap seller reliability, Build 2: the ship-by date and "Need one more day?"
              <OneMoreDay
                transactionId={transactionId}
                transactionRole={transactionRole}
                transitions={transitions}
                protectedData={protectedData}
                metadata={transactionMetadata}
              />
            ) : null}
            {deliveryMethod === 'shipping' ? (
              // CapeSwap seller reliability, Build 3: the photo taken before shipping (over $300)
              <ShipPhotoProof
                transactionId={transactionId}
                transactionRole={transactionRole}
                waitsToShip={stateData.processState === 'purchased'}
                lineItems={lineItems}
                protectedData={protectedData}
                metadata={transactionMetadata}
              />
            ) : null}
            {deliveryMethod === 'shipping' ? (
              // CapeSwap Send as a gift (10): "GIFT: no prices in the box" and the message
              <GiftNote
                protectedData={protectedData}
                transactionRole={transactionRole}
                orderId={transactionId?.uuid}
              />
            ) : null}
            {stateData.processState === 'purchased' && deliveryMethod === 'shipping' ? (
              // CapeSwap Heat & Rain Alert (14): the forecast before the seller ships
              <WeatherAlert
                transactionId={transactionId?.uuid}
                transactionRole={transactionRole}
                metadata={transactionMetadata}
              />
            ) : null}
            {isProvider &&
            stateData.processState === 'purchased' &&
            deliveryMethod === 'shipping' ? (
              // CapeSwap labels, Build 3: "Buy a label" (only while CapeSwap labels are on)
              <LabelCard
                transactionId={transactionId}
                metadata={transactionMetadata}
                protectedData={protectedData}
                listing={listing}
                shipsWithTracking={shipsWithTracking}
                labelOnly={shipsOnLabelOnly}
              />
            ) : null}
            {deliveryMethod === 'shipping' ? (
              // CapeSwap labels, Build 5: a CapeSwap label's tracking status (buyer and seller)
              <LabelTracking
                transactionId={transactionId}
                metadata={transactionMetadata}
                isProvider={isProvider}
                waitsToShip={stateData.processState === 'purchased'}
              />
            ) : null}
            {isProvider &&
            stateData.processState === 'purchased' &&
            deliveryMethod === 'shipping' ? (
              // CapeSwap Shipping help (fix #31): label pages, a packing tip, the tracking box.
              // CapeSwap labels: a bought label's tracking number is filled in the box.
              <ShipHelp
                listing={listing}
                onSendTracking={onSendTracking}
                sendInProgress={sendTrackingInProgress}
                filledTracking={labelsCore.usableLabelOf(transactionMetadata)}
              />
            ) : null}
            {isProvider &&
            stateData.processState === 'purchased' &&
            deliveryMethod === 'shipping' &&
            !listingDeleted ? (
              // CapeSwap How to pack this: "Ready to ship?" for the seller after a sale
              <PackingGuide listing={listing} variant="card" />
            ) : null}
            {/* CapeSwap payout date (fix #29): "You'll be paid about [date]" for the seller */}
            <PayoutDate
              transactionRole={transactionRole}
              lastTransition={transitions?.[transitions.length - 1]?.transition}
              transitions={transitions}
              processName={processName}
              processVersion={processVersion}
              metadata={transactionMetadata}
            />
            {/* CapeSwap report window (fix #19): "It arrived", then the days left to report */}
            <ReportWindow
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              lastTransition={transitions?.[transitions.length - 1]?.transition}
              transitions={transitions}
              deliveryMethod={deliveryMethod}
              metadata={transactionMetadata}
              processName={processName}
              processVersion={processVersion}
            />
            {isCustomer && stateData.processState === 'disputed' ? (
              // CapeSwap new 12 (9): the photos sent with "Report a problem", and room for more
              <DisputePhotos
                className={css.orderCard}
                transactionId={transactionId?.uuid}
                idPrefix="orderPage"
                titleId="HeroDrop.new12.disputePhotos.orderPageTitle"
              />
            ) : null}
            {/* CapeSwap Packing Score (15): "How was the packing?" for the buyer, once it arrived */}
            <PackingScore
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              transitions={transitions}
              deliveryMethod={deliveryMethod}
              metadata={transactionMetadata}
            />
            {/* CapeSwap Shelf shot reviews (22 features, 22): "Add shelf photos to your review"
                for the buyer, once they have left their review */}
            <ShelfShotsPanel
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              transitions={transitions}
              metadata={transactionMetadata}
            />
            {/* CapeSwap Shelf Card (19): "Print your shelf card" for the buyer, once delivered */}
            <ShelfCardLink
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              processState={stateData.processState}
            />
            {/* CapeSwap History (17): "Sell this on CapeSwap" for the buyer, once completed */}
            <SellThisAgain
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              processState={stateData.processState}
              listing={listing}
              listingFields={config?.listing?.listingFields}
              categoryKey={config?.categoryConfiguration?.key}
            />
            {/* CapeSwap Return Fingerprint (16): the return steps, once the team approved one */}
            <ReturnFingerprint
              transactionId={transactionId?.uuid}
              transactionRole={transactionRole}
              metadata={transactionMetadata}
            />
            <FeedSection
              rootClassName={css.feedContainer}
              hasMessages={messages.length > 0}
              hasTransitions={hasTransitions}
              fetchMessagesError={fetchMessagesError}
              activityFeed={activityFeed}
              isConversation={isInquiryProcess}
            />
            {/* CapeSwap Block (22 features, 5): no message box between two people with a block */}
            <BlockedChatGate otherUserId={otherUserId} className={css.chatSafety}>
              {sendMessageForm || (
                <div className={css.sendingMessageNotAllowed}>
                  {/* User friction X3: chat only after purchase */}
                  <FormattedMessage
                    id={
                      chatClosedReason === 'unpaid'
                        ? 'HeroDrop.chat.closedUntilPaid'
                        : chatClosedReason === 'expired'
                        ? 'HeroDrop.chat.closedNotPaid'
                        : 'TransactionPanel.sendingMessageNotAllowed'
                    }
                  />
                </div>
              )}
              {/* HeroDrop: a reminder under the composer to keep the deal on the site */}
              {sendMessageForm ? (
                <p className={css.keepOnSite}>
                  <FormattedMessage id="HeroDrop.chat.keepOnSite" />
                </p>
              ) : null}
            </BlockedChatGate>
            {/* CapeSwap Block and report (22 features, 5): report this chat, block this person */}
            {transactionId?.uuid && otherUserId ? (
              <ReportBlock
                className={css.chatSafety}
                type="thread"
                targetId={transactionId.uuid}
                userId={otherUserId}
                userName={otherUserDisplayNameString}
              />
            ) : null}

            {stateData.showActionButtons ? (
              <>
                <div className={css.mobileActionButtonSpacer}></div>
                <div className={css.mobileActionButtons}>{actionButtons('mobile')}</div>
              </>
            ) : null}
          </div>

          <div className={css.asideDesktop}>
            <div
              className={classNames(css.stickySection, { [css.noListingImage]: !showListingImage })}
            >
              <div className={css.detailCard}>
                <DetailCardImage
                  avatarWrapperClassName={css.avatarWrapperDesktop}
                  listingTitle={listingTitle}
                  image={firstImage}
                  provider={provider}
                  isCustomer={isCustomer}
                  showListingImage={showListingImage}
                  listingImageConfig={config.layout.listingImage}
                />

                <DetailCardHeadingsMaybe
                  showDetailCardHeadings={showDetailCardHeadings}
                  showListingImage={showListingImage}
                  listingTitle={
                    listingDeleted ? (
                      listingTitle
                    ) : (
                      <NamedLink
                        name="ListingPage"
                        params={{ id: listing.id?.uuid, slug: createSlug(listingTitle) }}
                      >
                        {listingTitle}
                      </NamedLink>
                    )
                  }
                  showPrice={showPrice}
                  price={listing?.attributes?.price}
                  intl={intl}
                />
                {showOrderPanel ? orderPanel : null}
                {showBreakDown ? (
                  <BreakdownMaybe
                    className={css.breakdownContainer}
                    orderBreakdown={orderBreakdown}
                    processName={stateData.processName}
                    priceVariantName={priceVariantName}
                  />
                ) : null}

                {stateData.showActionButtons ? (
                  <div className={css.desktopActionButtons}>{actionButtons('desktop')}</div>
                ) : null}
              </div>
              <DiminishedActionButtonMaybe
                id="desktop_disputeOrderButton"
                showButton={showDiminishedButton}
                onOpenModal={onOpenDiminishedModal}
                buttonMessage={diminishedButtonMessage}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
}

const TransactionPanel = injectIntl(TransactionPanelComponent);

export default TransactionPanel;
