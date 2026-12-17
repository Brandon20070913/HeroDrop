# Offers (Build 6, switch `OFFERS`): the purchase process with offer steps

**ON SHARETRIBE DEV SINCE 2026-12-16.** Pushed on Brandon's go as version 4 of
`default-purchase`, under the **new alias** `default-purchase/offers-1`. Alias `release-1`, which
every order uses today, was not moved (it still points at version 3). Test and Live have not been
touched. The website uses the new alias only while the switch `OFFERS` is `true`.

**Build 6B (switch `OFFERS_AUTOPAY`)** adds one step, `autopay-offer`, as version 5 under the
**new alias** `default-purchase/offers-2`. See "Build 6B" at the end. Aliases `release-1` and
`offers-1` are not moved by it.

## What is in this folder

- `default-purchase/process.edn`: Dev's live `default-purchase` version 3, unchanged, plus the
  offer steps added at the end of each list (after the two `CapeSwap offers` marks). It is made
  by a script from the version pulled from Dev, so nothing above the marks can differ.
- `default-purchase/templates/`: Dev's 29 email templates exactly as they are on Dev today,
  plus 17 new offer emails (`purchase-offer-*`; 16 from Build 6 and one from Build 6B). Their wording keys start with
  `CapeSwapEmails.Offers.`.

- `tools/`: the two scripts that made the folder. `make-offers-process.py <pulled Dev folder>
  <repo>` writes the process and copies Dev's templates; `make-offer-emails.py <repo>` writes
  the 17 offer emails. Pull Dev first:
  `sharetribe process pull --process default-purchase --alias release-1 --path <folder> -m herodrop-dev`.

Checked with `sharetribe process --path ext/offers/default-purchase` (it reads the local file
only): 46 new steps, 13 new states, 82 new email rules, no errors (45 steps and 78 email rules
are Build 6; one step and four email rules are Build 6B). The test
`server/api-util/capeswapOffers/offersProcess.test.js` checks the file on every test run.

Not in this folder: the label lines that wait in `ext/launch-basics` for their own review.

## The new steps in plain words

Customer = buyer, provider = seller. "Server only" means the step is privileged: a browser can
not run it. CapeSwap's server runs it after checking the amount and building the price lines.

| Step | Who | What it does | Server only |
| --- | --- | --- | --- |
| `make-offer-1` | Buyer | Starts an offer on a listing | Yes |
| `accept-offer-N` | Seller | Accepts the buyer's amount and holds one unit | Yes |
| `decline-offer-N` | Seller | Declines | No |
| `counter-offer-N` | Seller | Answers with another amount | Yes |
| `withdraw-offer-N` | Buyer | Takes the offer back while the seller has not answered | No |
| `accept-counter-N` | Buyer | Accepts the seller's amount and holds one unit | Yes |
| `decline-counter-N` | Buyer | Declines | No |
| `make-offer-2`, `make-offer-3` | Buyer | Answers a counter with another amount | Yes |
| `make-offer-N-auto-accept` | Buyer | The amount is at or above the seller's hidden "accept" amount: accepted at once | Yes |
| `make-offer-N-auto-decline` | Buyer | The amount is below the seller's hidden "decline" amount: declined at once | Yes |
| `expire-offer-N`, `expire-counter-N` | Timer | No answer 24 hours after that amount was named | |
| `close-offer-N`, `close-counter-N` | CapeSwap | The item sold or the listing closed | |
| `request-payment-for-offer` | Buyer | Starts the payment of an accepted offer | Yes |
| `confirm-offer-payment` | Buyer | The payment went through: the order joins the normal flow at "purchased" | No |
| `expire-offer-hold`, `expire-offer-payment` | Timer | Not paid 24 hours after the offer was accepted | |
| `cancel-offer-hold`, `cancel-offer-payment` | CapeSwap | Support ends a hold | |

N is the round: 1, 2 or 3.

## Rounds

One round is one amount from the buyer and one counter from the seller. Three rounds at most.

1. Buyer offers. Seller accepts, declines or counters.
2. Buyer accepts, declines or names a second amount. Seller accepts, declines or counters.
3. Buyer accepts, declines or names a third amount. Seller accepts, declines or counters.
4. After the seller's third counter the buyer can only accept or decline.

Each amount has its own state, so each one gets its own 24-hour timer and its own reminder
2 hours before the end.

## The hold

- When an offer is accepted (by the seller, by the buyer, or automatically), the step reserves
  one unit of the listing (`create-pending-stock-reservation`). Sharetribe itself then refuses
  any other checkout of that unit. A listing with one unit has none left to buy.
- The buyer has 24 hours from the acceptance to pay. Sharetribe allows one payment per order,
  so the payment stays open for the whole hold: a declined card can be tried again until the
  hold ends. (A normal order keeps its 15 minutes.)
- The buyer is reminded 2 hours before the hold ends, also when the payment was opened and
  left unfinished.
- Paid: `confirm-offer-payment` accepts the reservation and the order is "purchased", exactly
  like a normal order from there on. It sends the same three emails as a normal paid order.
- Not paid in 24 hours: the reservation is given back, the listing can be bought again, and
  the order ends in `offer-hold-expired`. The website will count that as one failed deal
  (built in the website part of Build 6, after this process is on Dev).

## Money

- Every step that names an amount sets the order's price lines on the server: the item at the
  offered amount, the listed shipping, and CapeSwap's fee on the offered amount.
- `request-payment-for-offer` sets the lines again, from the accepted amount the server saved,
  before the payment is made. Nothing can change them after that.
- Payment, capture, refund and payout use the same Sharetribe Stripe actions as today.

## Checked live on Dev (2026-12-16, test accounts, from a local run with `OFFERS=true`)

- A buyer's offer, a seller's counter, the buyer accepting the counter, the seller accepting an
  offer, and an offer the seller's hidden amount accepted right away. Each accept took the
  listing's one unit, so the listing showed "On hold".
- The accepted price on the checkout page (item line at the accepted price, the listed
  shipping, CapeSwap's 10% of the accepted price on the seller's side), and a declined test
  card on it. No offer was paid.
- The operator steps `cancel-offer-hold` and `cancel-offer-payment` over the Integration API:
  each gave the unit back and the listing opened again.
- Not run live: the 24 hour timers, the emails, decline, withdraw, rounds 2 and 3, and the
  operator `close-…` steps. They are covered by the tests in `server/api-util/capeswapOffers/`.

## What the push did and did not do

- Creates version 4 of `default-purchase` on Dev and the alias `default-purchase/offers-1`.
- Does not move `release-1`. Orders keep starting on version 3 until Brandon decides otherwise.
- The website uses the new alias only for offers, and only while `OFFERS` is `true`.
- Undo: delete the alias `default-purchase/offers-1`. Version 4 then has no way in.
- Test and Live need their own push later.

```
~/.yarn/bin/sharetribe process push --process default-purchase --path ext/offers/default-purchase -m herodrop-dev
~/.yarn/bin/sharetribe process create-alias --process default-purchase --version 4 --alias offers-1 -m herodrop-dev
```

## Build 6B: "Pay automatically if the seller accepts" (switch `OFFERS_AUTOPAY`)

### What is different from version 4

One new step, four email rules for it, one new email, and a one minute wait on three "accepted"
emails. Nothing else differs.

| Step | Who | What it does | Server only |
| --- | --- | --- | --- |
| `autopay-offer` | CapeSwap | Charges the buyer's saved card for an accepted offer: the order goes from "accepted, on hold" to "purchased" | Yes |

- `autopay-offer` runs, in this order: save the buyer's shipping address on the order, set the
  price lines, accept the held unit, make the payment with the buyer's default saved card
  (`stripe-create-payment-intent` with `:use-customer-default-payment-method? true`), capture
  it. These are Sharetribe's own Stripe actions. There is no payment made outside them.
- Only CapeSwap's server can run it (actor: operator, privileged). A browser can not.
- If the bank declines the card or asks for extra verification, Sharetribe refuses the whole
  step. Nothing changes: the offer stays accepted and on its 24 hour hold, and the buyer pays
  by hand with "Pay now", exactly as in Build 6.
- Emails after it: the new `purchase-offer-autopaid-to-customer` ("Offer accepted and paid"),
  and the same receipt, new-order and ship-reminder emails as any paid order.
- The "accepted" emails of the steps that can be followed by an automatic charge
  (`accept-offer-N`, `make-offer-N-auto-accept`) now wait one minute. When the charge went
  through, the order has left that state and Sharetribe drops them, so the buyer is not told
  to pay for something already paid. When it did not, the buyer's email says "We could not
  charge your saved card".

### The rules the website keeps

- The buyer ticks the box themself, per amount. A new amount from either side ends the choice.
- It needs a saved card and a saved shipping address. The order's note keeps the amount, the
  most the buyer agreed to pay, and which saved address: never the card or the address itself.
- The server charges the offer plus the listed shipping, with the same price lines as "Pay
  now". It never charges more than the total the buyer saw. No codes or rewards are used.
- The charge is tried once. A failed one writes the reason group (card, address, total, error)
  to the order's note, never the bank's message.
- Only when the seller accepts the buyer's amount (or the seller's hidden amount does). A buyer
  who accepts a counter pays by hand.
- Only for offers that started while `OFFERS_AUTOPAY` was on, because an older offer is on
  version 4, which has no such step.

### Turning it on

`OFFERS_AUTOPAY=true` needs `OFFERS=true`, `CHECKOUT_FAST=true` (its address book is the only
place a buyer saves and changes the address an automatic payment ships to) and the alias
`offers-2` on that marketplace. While
`OFFERS_AUTOPAY` is on, new offers start on `offers-2`; offers that started on `offers-1`
finish there. Turned off again, new offers start on `offers-1`, and no card is charged
automatically, also not for offers that already carry the choice.

### Checked live on Dev (2026-12-17, test accounts, from a local run)

- Pushed as version 5 with the alias `offers-2`. `release-1` and `offers-1` did not move.
- A buyer with a saved Stripe test card that declines when charged, and a saved sample
  address, sent an offer with the box ticked. The offer started on version 5. The seller saw
  "Pays instantly if you accept" and accepted.
- Sharetribe ran `autopay-offer` for CapeSwap's server and the bank's refusal came back as
  status 402, `transaction-payment-failed`. Nothing was charged. The offer stayed accepted and
  on hold, the note got `autopayFailed` with the reason "card", and both sides read that the
  card could not be charged. The buyer had "Pay now".
- The hold was then ended with `cancel-offer-hold`, and the card and address were removed.
- **Not run live: a charge that goes through.** It needs a paid test order.

### Push and undo

```
~/.yarn/bin/sharetribe process push --process default-purchase --path ext/offers/default-purchase -m herodrop-dev
~/.yarn/bin/sharetribe process create-alias --process default-purchase --version 5 --alias offers-2 -m herodrop-dev
```

- Does not move `release-1` (version 3) or `offers-1` (version 4).
- Undo: turn `OFFERS_AUTOPAY` off, then delete the alias `default-purchase/offers-2` once no
  open offer is left on it.
- Test and Live need their own push later.
