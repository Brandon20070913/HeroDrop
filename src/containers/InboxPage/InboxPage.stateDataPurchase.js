import {
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  CONDITIONAL_RESOLVER_WILDCARD,
  ConditionalResolver,
} from '../../transactions/transaction';

// Get UI data mapped to specific transaction state & role
export const getStateDataForPurchaseProcess = (txInfo, processInfo) => {
  const { transactionRole } = txInfo;
  const { processName, processState, states } = processInfo;
  const _ = CONDITIONAL_RESOLVER_WILDCARD;

  return (
    new ConditionalResolver([processState, transactionRole])
      .cond([states.INQUIRY, _], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.PENDING_PAYMENT, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.PENDING_PAYMENT, PROVIDER], () => {
        return { processName, processState, actionNeeded: true };
      })
      // Klarna at checkout (CHECKOUT_KLARNA): the buyer finishes on Klarna's page (or pays
      // with a card instead). The seller has nothing to do yet.
      .cond([states.KLARNA_PENDING_PAYMENT, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.CANCELED, _], () => {
        return { processName, processState, isFinal: true };
      })
      .cond([states.PURCHASED, PROVIDER], () => {
        return { processName, processState, actionNeeded: true, isSaleNotification: true };
      })
      .cond([states.DELIVERED, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      // CapeSwap launch basics, Build 5: the carrier's tracking shows it delivered
      .cond([states.CARRIER_DELIVERED, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.DISPUTED, _], () => {
        return { processName, processState, actionNeeded: true };
      })
      // Sealed item protection: the return steps of a claim. The seller adds the label and
      // checks the return; the buyer ships it.
      .cond([states.RETURN_LABEL_DUE, PROVIDER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.RETURN_REQUESTED, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.RETURN_DELIVERED, PROVIDER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.COMPLETED, _], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.REVIEWED_BY_PROVIDER, CUSTOMER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.REVIEWED_BY_CUSTOMER, PROVIDER], () => {
        return { processName, processState, actionNeeded: true };
      })
      .cond([states.REVIEWED, _], () => {
        return { processName, processState, isFinal: true };
      })
      .default(() => {
        // Default values for other states
        return { processName, processState };
      })
      .resolve()
  );
};
