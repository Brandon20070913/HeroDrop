import {
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  CONDITIONAL_RESOLVER_WILDCARD,
  ConditionalResolver,
} from '../../transactions/transaction';

/**
 * Get state data against product process for TransactionPage's UI.
 * I.e. info about showing action buttons, current state etc.
 *
 * @param {*} txInfo detials about transaction
 * @param {*} processInfo  details about process
 */
export const getStateDataForPurchaseProcess = (txInfo, processInfo) => {
  const {
    transaction,
    transactionRole,
    nextTransitions,
    pickupCodeOn = false,
    onOpenShipModal = null,
    onShipPhotoMissing = null,
    onBoxPhotosMissing = null,
  } = txInfo;
  const isProviderBanned = transaction?.provider?.attributes?.banned;
  const isShippable = transaction?.attributes?.protectedData?.deliveryMethod === 'shipping';
  // CapeSwap Local pickup (22 features, 9): a pickup is finished with the buyer's code
  // (the pickup card), not with the plain "mark delivered" button
  const needsHandoffCode =
    pickupCodeOn && transaction?.attributes?.protectedData?.deliveryMethod === 'pickup';
  const _ = CONDITIONAL_RESOLVER_WILDCARD;

  const {
    processName,
    processState,
    states,
    transitions,
    isCustomer,
    actionButtonProps,
    leaveReviewProps,
  } = processInfo;

  return new ConditionalResolver([processState, transactionRole])
    .cond([states.INQUIRY, CUSTOMER], () => {
      const transitionNames = Array.isArray(nextTransitions)
        ? nextTransitions.map(t => t.attributes.name)
        : [];
      const requestAfterInquiry = transitions.REQUEST_PAYMENT_AFTER_INQUIRY;
      const hasCorrectNextTransition = transitionNames.includes(requestAfterInquiry);
      const showOrderPanel = !isProviderBanned && hasCorrectNextTransition;
      return { processName, processState, showOrderPanel, showDetailCardHeadings: true };
    })
    .cond([states.INQUIRY, PROVIDER], () => {
      return { processName, processState, showDetailCardHeadings: true };
    })
    .cond([states.PURCHASED, CUSTOMER], () => {
      // User friction X2: no "I've received my order" before the seller marks it shipped (or
      // handed over, for a pickup). That step pays the seller at once and ends the CapeSwap
      // Guarantee, so it waits for the "delivered" step below. The extra info says the buyer
      // hears when it ships. (The order steps on Sharetribe still allow it; see the report.)
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showExtraInfo: true,
      };
    })
    .cond([states.PURCHASED, PROVIDER], () => {
      if (needsHandoffCode) {
        return { processName, processState, showDetailCardHeadings: true };
      }
      const actionButtonTranslationId = isShippable
        ? `TransactionPage.${processName}.${PROVIDER}.transition-mark-delivered.actionButtonShipped`
        : `TransactionPage.${processName}.${PROVIDER}.transition-mark-delivered.actionButton`;

      // CapeSwap launch basics, Build 5: the button opens the "Mark as shipped" window, which
      // saves the tracking number first (TransactionPage passes onOpenShipModal only while
      // Build 5 is on)
      const shipWithTracking = isShippable && typeof onOpenShipModal === 'function';
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showActionButtons: true,
        primaryButtonProps: actionButtonProps(transitions.MARK_DELIVERED, PROVIDER, {
          actionButtonTranslationId,
          // CapeSwap seller reliability, Build 3: an order over $300 needs its photo first;
          // until then the button brings the seller to the photo
          // Sealed item protection: a factory sealed order needs its box photos first
          ...(isShippable && typeof onBoxPhotosMissing === 'function'
            ? { onAction: onBoxPhotosMissing }
            : isShippable && typeof onShipPhotoMissing === 'function'
            ? { onAction: onShipPhotoMissing }
            : shipWithTracking
            ? { onAction: onOpenShipModal }
            : {}),
        }),
      };
    })
    .cond([states.DELIVERED, CUSTOMER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showDispute: true,
        showActionButtons: true,
        primaryButtonProps: actionButtonProps(transitions.MARK_RECEIVED, CUSTOMER),
      };
    })
    .cond([states.CARRIER_DELIVERED, CUSTOMER], () => {
      // CapeSwap launch basics, Build 5: the carrier's tracking shows it delivered (orders on
      // the prepared process version only). The buyer can report a problem, with this order
      // step's own dispute, or mark it received.
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showDispute: true,
        disputeTransition: transitions.DISPUTE_AFTER_CARRIER_DELIVERED,
        showActionButtons: true,
        primaryButtonProps: actionButtonProps(
          transitions.MARK_RECEIVED_AFTER_CARRIER_DELIVERED,
          CUSTOMER
        ),
      };
    })
    .cond([states.COMPLETED, _], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsFirstLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED_BY_PROVIDER, CUSTOMER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsSecondLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED_BY_CUSTOMER, PROVIDER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsSecondLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED, _], () => {
      return { processName, processState, showDetailCardHeadings: true, showReviews: true };
    })
    .default(() => {
      // Default values for other states
      return { processName, processState, showDetailCardHeadings: true };
    })
    .resolve();
};
