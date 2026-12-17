# Offers (Build 6, switch `OFFERS`): the purchase process with offer steps

**ON SHARETRIBE DEV SINCE 2026-12-16.** Pushed on Brandon's go as version 4 of
`default-purchase`, under the **new alias** `default-purchase/offers-1`. Alias `release-1`, which
every order uses today, was not moved (it still points at version 3). Test and Live have not been
touched. The website uses the new alias only while the switch `OFFERS` is `true`.

## What is in this folder

- `default-purchase/process.edn`: Dev's live `default-purchase` version 3, unchanged, plus the
  offer steps added at the end of each list (after the two `CapeSwap offers` marks). It is made
  by a script from the version pulled from Dev, so nothing above the marks can differ.
- `default-purchase/templates/`: Dev's 29 email templates exactly as they are on Dev today,
  plus 16 new offer emails (`purchase-offer-*`). Their wording keys start with
  `CapeSwapEmails.Offers.`.

- `tools/`: the two scripts that made the folder. `make-offers-process.py <pulled Dev folder>
  <repo>` writes the process and copies Dev's templates; `make-offer-emails.py <repo>` writes
  the 16 offer emails. Pull Dev first:
  `sharetribe process pull --process default-purchase --alias release-1 --path <folder> -m herodrop-dev`.

Checked with `sharetribe process --path ext/offers/default-purchase` (it reads the local file
only): 45 new steps, 13 new states, 78 new email rules, no errors. The test
`server/api-util/capeswapOffers/offersProcess.test.js` checks the file on every test run.

Not in this version: Build 6B ("pay automatically if the seller accepts") and the label lines
that wait in `ext/launch-basics` for their own review.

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
