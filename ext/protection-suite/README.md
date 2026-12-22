# Protection suite: the purchase process with payout holds (PREPARED ONLY)

**Where it is:** nowhere. This folder was never pushed to Dev, Test or Live. It changes when a
seller is paid, so it waits for the developer review and Brandon's "yes".

It is `ext/sealed-protection/default-purchase` (the process with the return steps) plus the steps
below, made by `tools/make-holds-process.js`. The step list is `src/util/capeswapHoldStepsCore.js`.
`server/api-util/capeswapProtection/holdProcess.test.js` checks on every test run that the file
matches the list, that no other step changed, and that the file is what the script writes.

## Why it is needed

Sharetribe's own timers pay the seller or refund the buyer, and CapeSwap's server can't stop a
timer. Without these steps the suite stops everything **CapeSwap** does on a flagged order, but not
what the timer does:

| Situation                                  | What the timer does today                      |
| ------------------------------------------ | ---------------------------------------------- |
| Bank dispute on an order not shipped yet   | refunds the buyer after 14 days                |
| Bank dispute on an order with a claim      | refunds the buyer 60 days after the claim      |
| Return with the wrong weight, delivered    | refunds the buyer after 2 days                 |
| Return in CapeSwap's review                | refunds the buyer after 14 days                |

## The new steps

Only CapeSwap (the operator) can run them, except the one timer.

| Step                                  | From → to                                 | Money             |
| ------------------------------------- | ----------------------------------------- | ----------------- |
| `operator-review-return`              | return-delivered → return-review          |                   |
| `operator-hold-payout-from-<state>`   | delivered, carrier-delivered → payout-hold |                  |
| `operator-release-payout`             | payout-hold → received                    | seller is paid    |
| `operator-dispute-from-payout-hold`   | payout-hold → disputed                    |                   |
| `auto-release-payout` (60 days)       | payout-hold → received                    | seller is paid    |
| `operator-freeze-from-<state>`        | every state a paid order waits in → bank-dispute |            |
| `operator-pay-after-bank-dispute`     | bank-dispute → received                   | seller is paid    |
| `operator-refund-after-bank-dispute`  | bank-dispute → canceled                   | buyer is refunded |
| `operator-close-lost-bank-dispute`    | bank-dispute → bank-refunded              | none              |

`bank-dispute` has no timer on purpose: an order can't be refunded twice while the bank decides. An
order there stays until CapeSwap ends it.

## For the developer review

1. **How long can a payout wait?** Check Sharetribe's and Stripe's longest time between a payment
   and `stripe-create-payout`. A bank dispute can take longer than two months.
2. **`stripe-refund-payment` on a disputed charge:** check what Stripe answers.
3. **A lost dispute after the seller was paid:** Stripe takes the money from CapeSwap. Taking it back
   from the seller is a transfer reversal (`takeBackPayout` in
   `server/api-util/capeswapProtection/payoutHold.js`, switched off). The terms must allow it.

## Before it can be used

After the review, and before pushing it anywhere:

1. The website must know the three new states (`src/transactions/transactionProcessPurchase.js`) and
   have words for them on the order page.
2. The server must run the steps: `holdStepFor` in `payoutHold.js` answers which one. The places are
   the bank dispute notice (`chargebacks.js`) and the weight check (`orderGuards.js`).
3. The claims admin page needs buttons for an order in `bank-dispute` and `payout-hold`.
4. Then: push to Dev, test there, set `PROTECT_HOLDS_FROM_PROCESS_VERSION` and
   `PROTECT_PAYOUT_HOLDS=true` on staging. Live only after Brandon's "yes".

Any later version of `default-purchase` must be built from this folder once it is in use, or its
orders would miss these steps.
