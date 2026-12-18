# Klarna at checkout (switch `CHECKOUT_KLARNA`): the purchase process with Klarna steps

**ON SHARETRIBE DEV SINCE 2026-12-17.** Pushed on Brandon's go as version 7 of `default-purchase`,
under the **new alias** `default-purchase/klarna-1`. No existing alias moved: `release-1` still
points at version 3, `offers-1` at 4 and `offers-2` at 5. Test and Live have not been touched. The
website uses the new alias only for an order the buyer pays with Klarna, and only while the switch
`CHECKOUT_KLARNA` is `true`.

After the push, version 7 was pulled back and compared with this folder: the same 81 steps and 126
email rules in the same order, and the same 46 email templates.

## What is in this folder

- `default-purchase/process.edn`: `ext/offers/default-purchase` (what Dev runs as version 5, alias
  `offers-2`), unchanged, plus the Klarna steps added at the end of each list (after the two
  `CapeSwap Klarna` marks). It is made by a script, so nothing above the marks can differ.
- `default-purchase/templates/`: the same 46 email templates as `ext/offers`. Klarna adds no email
  of its own: a paid Klarna order sends the same three emails as a paid card order.
- `tools/make-klarna-process.py <repo>`: the script that made the folder.

Checked with `sharetribe process --path ext/klarna/default-purchase` (it reads the local file only):
5 new steps, 1 new state, 6 new email rules, no errors. The test
`server/api-util/capeswapKlarna/klarnaProcess.test.js` checks the file on every test run.

## The new steps in plain words

Customer = buyer. "Server only" means the step is privileged: a browser can not run it. CapeSwap's
server runs it after working out the price lines.

| Step                              | Who      | What it does                                                                                               | Server only |
| --------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- | ----------- |
| `request-klarna-payment`          | Buyer    | Starts the order: holds one unit, sets the price lines, and Sharetribe prepares a Klarna payment at Stripe | Yes         |
| `confirm-klarna-payment`          | Buyer    | The buyer approved at Klarna and came back: the order is "purchased"                                       | No          |
| `operator-confirm-klarna-payment` | CapeSwap | The same, for a buyer who paid at Klarna and never came back                                               |             |
| `expire-klarna-payment`           | Timer    | Not finished 30 minutes after it started: the unit is given back                                           |             |
| `cancel-klarna-payment`           | CapeSwap | The buyer chose "Pay with a card instead", or support ended it                                             |             |

The one new state is `klarna-pending-payment`: the order waits for the buyer to finish on Klarna's
page. An order that ends without being paid lands in `payment-expired`, the same state as a card
order that timed out.

## How one Klarna order runs

1. At checkout the buyer chooses Klarna and presses "Continue to Klarna". `request-klarna-payment`
   runs on the server. It uses the same price lines as a card order: the buyer pays, and the seller
   gets, exactly the same.
2. Stripe takes the buyer to Klarna's page. Nothing is charged before the buyer approves there.
3. Klarna sends the buyer back to `/order/<id>/klarna-return`. That page asks Stripe how the payment
   stands. Paid: it runs `confirm-klarna-payment` and shows the order.
4. If the buyer never comes back, CapeSwap's server tries `operator-confirm-klarna-payment` about
   once a minute while the order waits (`server/api-util/capeswapKlarna/watch.js`). Sharetribe
   checks the payment with Stripe inside that step, so it only goes through when the buyer really
   paid.
5. Not paid in 30 minutes: `expire-klarna-payment`. If Klarna did take a payment in the meantime and
   nobody confirmed it, this step refunds it in full.

A card order keeps its own steps and its own 15 minutes. Nothing about it changes.

## Money

- Payment, capture, refund and payout use Sharetribe's own Stripe actions:
  `stripe-create-payment-intent-push` (with the payment type `klarna`),
  `stripe-confirm-payment-intent`, `stripe-capture-payment-intent`, `stripe-refund-payment`.
  CapeSwap's server never creates a payment, a charge, a transfer or a refund itself.
- The price lines are the card order's lines. CapeSwap's 10% seller fee is the same. Stripe's higher
  Klarna fee comes out of CapeSwap's share, like the card fee does today.
- From "purchased" on, a Klarna order is an order like any other: shipping, delivery, the Guarantee,
  refunds and the payout run on the same steps.

## What the website keeps to

- Klarna is offered only while `CHECKOUT_KLARNA` is `true`, for a new order in US dollars that ships
  to a US address, with a total from $50 to $10,000. Not for local pickup, not for an accepted
  offer, not in Family Mode. The numbers are in `src/config/configCapeSwapBuying.js` (`klarna`). The
  server checks all of it again before a Klarna order starts.
- The server decides the alias: a Klarna order always starts on `klarna-1`, whatever the browser
  sent. Card orders keep starting on the alias they use today.
- A server without the Sharetribe Integration API keys refuses Klarna orders, because it could not
  finish a paid order whose buyer never comes back.

## Checked on Sharetribe Dev on December 17, 2026

A local run of this branch against Sharetribe Dev, with Stripe test keys and `CHECKOUT_KLARNA=true`.
Two test orders of $506.00 each: a $500 item plus \$6 shipping.

- **Sharetribe accepts the payment type `klarna`** on `stripe-create-payment-intent-push`. Both
  orders started on version 7 and the page moved to Klarna's test page.
- **`operator-confirm-klarna-payment` on an unpaid order is refused** (the answer is a 409) and
  nothing changes: the order still waits. The server job reads that as "still waiting".
- **The 30 minute timer works.** The first order was left unpaid. Sharetribe ended it by itself 30
  minutes after it started (`expire-klarna-payment`), the price lines were reversed to \$0.00 and
  the item was in stock again. A try to pay on Klarna's page after that was refused by Klarna, and
  the buyer came back to "This order wasn't paid in time".
- **A paid order reaches `purchased`.** The second order was approved on Klarna's test page. The
  return page ran `confirm-klarna-payment`, 33 seconds after the order started. The buyer paid
  $506.00, the seller's payout is $456.00 (the usual 10% of the item price taken off), and the item
  is out of stock. The order page shows the "Paid" step like a card order.
- **Nothing was blocked** with the site's security header in blocking mode (`REACT_APP_CSP=block`)
  on the way to Klarna and back. No host had to be added to `server/csp.js`.
- The server job noted the first order when it started waiting and dropped it when it ended.

## Not checked yet

- The server job finishing an order whose buyer paid at Klarna and never came back. Its parts were
  seen working (it notes a waiting order, and its "finish" call is refused while unpaid), but no
  order was left for it to finish. To test: stop the browser from returning after "Pay".
- The refund the timer makes when a payment arrives in the same moment the 30 minutes end.
- The emails for the Klarna steps. They go to the test accounts' inboxes.
- Stripe's own record of the payment. The read-only key on the test computer cannot read payments.
- Whether a seller's live Stripe account needs a Klarna permission of its own. On Dev the test
  seller's account took a Klarna payment without one. Stripe's pages say connected accounts may need
  the `klarna_payments` capability. This belongs in the question to Sharetribe.
- Sharetribe's action reference still does not list `klarna` as an allowed type for
  `stripe-create-payment-intent-push` (`docs/pay-later-check.md`). It works on Dev today, but
  Sharetribe's own answer is still needed before the live site.

## What the push did and did not do

- Created version 7 of `default-purchase` on Dev and the alias `default-purchase/klarna-1`.
- Did not move `release-1`, `offers-1` or `offers-2`.
- Undo: turn `CHECKOUT_KLARNA` off, then delete the alias `default-purchase/klarna-1` once no Klarna
  order is left waiting on it.
- Test and Live need their own push later.

The two commands that were run:

```
~/.yarn/bin/sharetribe process push --process default-purchase --path ext/klarna/default-purchase -m herodrop-dev
~/.yarn/bin/sharetribe process create-alias --process default-purchase --version 7 --alias klarna-1 -m herodrop-dev
```
