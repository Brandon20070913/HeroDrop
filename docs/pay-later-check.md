# Pay later check: Klarna, Affirm and Cash App Pay for orders

Checked on December 16, 2026 (Build 3 of the checkout, price, offers and alerts job). This is a
write-up only. No code, no process and no setting was changed.

## Update, December 17, 2026: Klarna is built, behind a switch that is off

Klarna at checkout is now in the code, behind the setting `CHECKOUT_KLARNA`. It is off unless that
setting is `true`, and with it off checkout is exactly what it was. Affirm and Cash App Pay are not
built.

- The process steps are in `ext/klarna/`, with a note on how one order runs
  (`ext/klarna/README.md`). They are on Sharetribe Dev since December 17 as version 7 of the
  purchase process, under a new alias, `default-purchase/klarna-1`. No existing alias moved.
- A test on December 17 answered part of the open point below. On Sharetribe's test marketplace a
  Klarna order started, was approved on Klarna's test page and reached the paid state. An unpaid one
  ended by itself after 30 minutes with nothing charged. So Sharetribe accepts Klarna today, even
  though its list of allowed payment types still does not name it. Their answer is still needed
  before this goes on at the live site, because a type that is not on their list could stop working
  without notice. Ask them also whether sellers' Stripe accounts need a Klarna permission.
- Instead of a new Stripe webhook, CapeSwap's server looks at waiting Klarna orders once a minute
  and finishes the ones that are paid. A buyer who pays at Klarna and never comes back still gets
  their order. An order that is not paid in 30 minutes is ended and nothing is kept.
- The fee in section 3 is carried by CapeSwap as built. Buyers pay and sellers get the same as with
  a card.

Everything below is the check as it was written on December 16.

## Short answer

- **Today it cannot be built.** Sharetribe's action for this kind of payment
  (`stripe-create-payment-intent-push`) lists six allowed types: `alipay`, `bancontact`, `eps`,
  `giropay`, `ideal`, `p24`. Klarna, Affirm and Cash App Pay are not among them.
- **But the same Sharetribe page disagrees with itself.** Its description of that action names
  Affirm and Klarna among the supported methods and says pay later methods fit. The list of allowed
  values under it does not include them. Cash App Pay is not mentioned anywhere on the page. Only
  Sharetribe can say which part is current. A message for them is at the end.
- **If Sharetribe says yes, it is a build of its own.** It needs a new version of the purchase
  process, checkout work, a finished return page, and a new Stripe webhook. Sellers' Stripe accounts
  need a new permission for each method.
- **Klarna and Affirm cost about twice what a card costs.** About 6% plus 30 cents, against 2.9%
  plus 30 cents. With a 10% commission and no buyer fees, that comes out of CapeSwap's share. Cash
  App Pay costs the same as a card.
- **The CapeSwap Guarantee still works as built,** because it only ever refunds in full. Each refund
  costs CapeSwap more, and a few points need your lawyer (section 7).
- **Affirm lists marketplaces as a restricted business type.** That needs an answer from Stripe
  before anything else is planned for Affirm.

## 1. Why the membership page shows them and orders do not

The membership page is a Stripe payment link, a page Stripe hosts. Stripe picks the payment methods
there, and the money goes straight to CapeSwap. No seller is involved.

An order is different. Sharetribe creates the payment through its own Stripe actions, on behalf of
the seller, and holds the money until the seller is paid. Only payment types that Sharetribe's
actions accept can be used. Ground rule 5 of this job says orders must stay inside those actions,
because payouts, refunds and the Guarantee depend on them.

## 2. What Sharetribe's pages say today

Pages read on December 16, 2026:

- Action reference: https://www.sharetribe.com/docs/references/transaction-process-actions/
- Push payments in the template: https://www.sharetribe.com/docs/template/payments/push-payments/

What they say about `stripe-create-payment-intent-push`:

| Point                 | What the page says                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Allowed types         | The `paymentMethodTypes` value is required and must be one or more of `alipay`, `bancontact`, `eps`, `giropay`, `ideal`, `p24`.                       |
| Description above it  | Names Alipay, Affirm, Bancontact, EPS, giropay, iDEAL, Klarna and Przelewy24 as some of the supported methods, and says the list is not complete.     |
| What qualifies        | Methods with immediate payment confirmation that Stripe's PaymentIntents API supports. It names cards, bank transfers, digital wallets and pay later. |
| No pre-authorization  | The payment is taken in full as soon as the buyer approves it in their bank or app. There is no hold first.                                           |
| Refunds               | After that, the payment can only be undone with a full refund.                                                                                        |
| Stripe's fee          | A full refund does not give Stripe's processing fee back to the marketplace.                                                                          |
| Their advice          | Use a process where nobody has to accept the order after payment. CapeSwap's purchase process is already like that.                                   |
| Checking the type     | The type comes in with the buyer's request, so the marketplace's server should check it. The template has an allow list for this, empty by default.   |
| Buyer never returns   | The order is not confirmed, the timer expires it, and the buyer is refunded in full. The marketplace pays Stripe's fee. They advise a Stripe webhook. |
| Template support      | The template has no webhook handler. Push methods cannot be saved for later use.                                                                      |
| Klarna, Cash App etc. | The template page does not mention Klarna, Affirm, Cash App Pay or pay later at all, and does not say how to ask for more types.                      |

So your statement is right about the allowed list. The open point is the description on the same
page, which names Affirm and Klarna. The template's own notes in this repository also use MobilePay
as an example, and MobilePay is not in the list of six either. That suggests the list on the
reference page may be older than the rest.

## 3. What Stripe says about each method

From Stripe's pages for Klarna, Affirm and Cash App Pay, its pricing page and its refunds page, read
on December 16, 2026. Prices are Stripe's published US prices. Your account may differ.

|                                | Klarna                                                                    | Affirm                                                                                                   | Cash App Pay                                                     |
| ------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| US business, US buyers, USD    | Yes                                                                       | Yes, same-country sales only                                                                             | Yes, US only                                                     |
| Works with Connect             | Yes, all charge types                                                     | Yes                                                                                                      | Yes                                                              |
| Permission on seller's account | `klarna_payments`                                                         | `affirm_payments`                                                                                        | `cashapp_payments`                                               |
| Order size                     | Pay in 4 from $1 to $10,000                                               | From $35. For platforms: Pay in 4 for $50 to \$249.99                                                    | From $0.50. Stripe suggests under $2,000                         |
| Fee per paid order (US)        | 5.99% + \$0.30                                                            | 6% + \$0.30                                                                                              | 2.9% + \$0.30                                                    |
| How the buyer pays             | Sent to Klarna, up to 3 hours to finish                                   | Sent to Affirm, 12 hours to accept the plan                                                              | Phone: sent to the app. Computer: QR code. 10 minutes to approve |
| Hold first, charge later       | Stripe allows it                                                          | Stripe allows it                                                                                         | Stripe allows it                                                 |
| Refunds at Stripe              | Full or part, within 180 days                                             | Full or part, within 120 days                                                                            | Full or part, within 90 days                                     |
| Refund reaches the buyer       | Usually 5 to 7 business days                                              | Up to 2 days. Interest the buyer paid is not returned                                                    | Up to 10 business days. Cannot be cancelled                      |
| Who decides a dispute          | Not stated on the page                                                    | Affirm, within 60 days                                                                                   | Cash App, within 58 days                                         |
| Dispute notes                  | \$15 for a lost dispute                                                   | Money is taken at once. 15 days to answer                                                                | Buyer has 120 days. Fee kept either way                          |
| Stripe's fraud tool (Radar)    | Yes                                                                       | No                                                                                                       | No                                                               |
| Can be saved for next time     | At Stripe yes, through Sharetribe no                                      | No                                                                                                       | At Stripe yes, through Sharetribe no                             |
| Business limits                | Consumers only, no business buyers. Has its own list of banned businesses | **Marketplaces are listed as restricted.** Stamp and coin stores and pawn shops are listed as prohibited | Collectibles and resale are not named                            |

Two rows need a note:

- **Hold first, charge later.** Stripe allows a hold for all three. Sharetribe's push action does
  not use it. Through Sharetribe the money is always taken at once.
- **Refunds.** Stripe allows part refunds for all three. Sharetribe's refund action is a full refund
  only. Stripe's refunds page says its processing fee from the first payment is not given back.

## 4. What this site already has

- **Leftover parts from the template.** This copy of the template (12.8.0) ships with unfinished
  parts for push payments: a return page at `/l/:slug/:id/checkout/return`
  (`CheckoutPageRedirectReturn`, which the template itself calls a proof of concept), a list of
  payment methods with only `card` in it (`src/transactions/paymentMethods.js`), and an empty server
  allow list (`server/api-util/pushPaymentMethodValidation.js`). None of it has ever run on
  CapeSwap.
- **The purchase process has no step for it.** It only has the card step
  (`stripe-create-payment-intent`). Refund steps are full refunds, and they exist only before the
  seller is paid.
- **Checkout is heavily changed.** Faster checkout (Build 1), Apple Pay and Google Pay (Build 2),
  the total check that stops a charge the page did not show, promo codes, gift messages and the
  budget note all sit in the card path. A pay later path has to go through every one of them.
- **One Stripe webhook exists** (`server/api/capeswapStripeAccountWebhook.js`, for changes to a
  seller's payout account). It is the pattern to reuse: it checks Stripe's signature and sits in
  front of staging's password.
- **A seller lookup exists.** Build 2 added a server answer that gives checkout the seller's Stripe
  account. The same place could say which methods that seller's account can take.

## 5. What it would take, if Sharetribe says yes

Nothing below is started. It is the list of work, in order.

1. **Sharetribe.** They allow `klarna`, `affirm` and `cashapp` as payment types for CapeSwap, and
   answer the questions in section 9.
2. **Stripe, in your account (your clicks).** Turn the methods on for the platform and for connected
   accounts. Every seller's account needs the method's permission, for example `klarna_payments`.
   Who asks Stripe for it, Sharetribe or CapeSwap, is a question for Sharetribe. Sellers who already
   signed up need it added too. Stripe may review accounts.
3. **Purchase process, new version.** Two new buyer steps that start a push payment
   (`request-push-payment` and its after-inquiry twin), built like today's card steps but with
   `stripe-create-payment-intent-push`. One new step that CapeSwap's server can run to confirm an
   order after Stripe says it is paid. A decision on the payment timer (see below). Per ground rule
   4 this is a new process version under a new alias in the test environment, with the diff shown to
   you first. Build 6 (offers) also needs a new process version, so the two should be planned
   together.
4. **Checkout.** A payment method choice next to the card form and the wallet button. Each method
   shows only when the order total is inside its limits and the seller's account can take it. The
   pay later path must send the same order as a card: same address, same total check, same discount
   rules.
5. **Return page.** The template's proof of concept has to be finished and styled. It must cope with
   a buyer who comes back in another browser or on another device, which the template says it does
   not handle.
6. **Stripe webhook.** A new one for Stripe's payment succeeded and payment failed notices, so an
   order is confirmed even when the buyer closes the tab after approving. Without it, such an order
   is refunded by the timer and CapeSwap pays Stripe's fee.
7. **Server allow list, texts, tests.** The allowed types go in the server's list. All new text goes
   in the translation files. Tests as in Builds 1 and 2.
8. **A switch, default off.** One per method would let you turn on Cash App Pay without Klarna.

**The payment timer.** Today an unpaid order expires after 15 minutes and the item is free again.
Klarna gives the buyer up to 3 hours and Affirm 12 hours. Keeping 15 minutes means a slow buyer
loses the order. A longer timer means a one-of-a-kind item is held longer by someone who may never
pay. This is your call.

**Size.** At least as large as Build 2, plus a purchase process change. Because it changes how
people pay, it stays off until the developer review is done.

**Offers (Build 6B).** Paying an accepted offer automatically needs a saved payment method. Pay
later methods cannot be saved through Sharetribe, so they could not be used for that.

## 6. The three limits you named

| Limit                    | With a card today                                                                          | With Klarna, Affirm or Cash App Pay                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| No pre-authorization     | A hold is placed, then taken a moment later when the order is confirmed.                   | Money is taken when the buyer approves. If the order is then not confirmed, it must be refunded. |
| Full refunds only        | CapeSwap's process only does full refunds already.                                         | The same. A part refund through Sharetribe is not possible.                                      |
| Stripe's fee is not back | True for a card order refunded after payment. An order that never completes costs nothing. | True for every refund, including orders that never complete. The fee is about twice as high.     |

## 7. What it means for the CapeSwap Guarantee

This section is about how the money would move. It is not Guarantee wording. Any change to what
buyers are told needs your lawyer.

**What stays the same**

- A Guarantee refund is a full refund through Sharetribe, as today.
- The seller is still paid only after the order is received or the timer runs out.
- The windows Stripe gives for a refund (90 to 180 days) are much longer than the time before a
  seller is paid.

**What changes**

1. **Each refund costs more.** On a refunded $105 order CapeSwap loses about $3.35 with a card and
   about \$6.60 with Klarna or Affirm.
2. **A new kind of loss.** A buyer who approves the payment and never comes back is charged and then
   refunded by the timer. With a card this costs nothing. With pay later it costs Stripe's fee, and
   the buyer sees a charge and waits for the refund. The webhook in section 5 is there to prevent
   most of these.
3. **Refunds reach the buyer more slowly.** Up to 7 business days for Klarna and up to 10 for Cash
   App Pay.
4. **An Affirm refund may not be the whole amount the buyer paid.** Stripe's page says interest the
   buyer already paid to Affirm is not returned.
5. **Disputes are decided by Affirm or Cash App,** not by card rules. Stripe takes the disputed
   money at once and CapeSwap has about two weeks to answer. A Cash App buyer has 120 days to
   dispute, long after the seller was paid. The shipping photo and delivery record CapeSwap already
   keeps would be the evidence.
6. **A buyer could use both the Guarantee and a dispute** with the pay later company for the same
   order. The process for that case has to be written down before launch.
7. **The buyer owes the pay later company, not CapeSwap.** Late fees or interest are theirs to
   charge. CapeSwap adds no fee, but the buyer may still pay more than the price shown.

**For your lawyer** (placeholders, not wording)

- [PLACEHOLDER: does "no buyer fees" need a note when a pay later company charges interest or late
  fees?]
- [PLACEHOLDER: does the Guarantee need a line on refund timing and on Affirm interest not being
  returned?]
- [PLACEHOLDER: which state and federal rules apply to showing pay later offers at checkout?]
- [PLACEHOLDER: should pay later be hidden while Family Mode is on?]

## 8. What the fees do to CapeSwap's 10%

Stripe's fee is charged on the whole payment, item plus shipping. CapeSwap keeps 10% of the item
price and pays Stripe's fee out of it. Numbers are rounded.

| Order                    | CapeSwap's 10% | Card or Cash App Pay: fee, then what is left | Klarna: fee, then what is left | Affirm: fee, then what is left |
| ------------------------ | -------------- | -------------------------------------------- | ------------------------------ | ------------------------------ |
| $50 item + $5 shipping   | \$5.00         | $1.90, leaves $3.10                          | $3.59, leaves $1.41            | $3.60, leaves $1.40            |
| $100 item + $5 shipping  | \$10.00        | $3.35, leaves $6.65                          | $6.59, leaves $3.41            | $6.60, leaves $3.40            |
| $250 item + $10 shipping | \$25.00        | $7.84, leaves $17.16                         | $15.87, leaves $9.13           | $15.90, leaves $9.10           |

With Klarna or Affirm, CapeSwap keeps about half of what it keeps on a card order. The "no buyer
fees" rule means this cannot be passed on to the buyer.

## 9. Open questions

**For Sharetribe** (these are in the message below)

1. Can `klarna`, `affirm` and `cashapp` be used with `stripe-create-payment-intent-push` today? If
   not, can they be enabled for CapeSwap, at what cost and when?
2. Who asks Stripe for the permission on each seller's account, and what happens for sellers who
   already signed up?
3. How should the server confirm an order after a Stripe webhook when the buyer does not return?
4. Is the payment made on behalf of the seller, as with cards?

**For Stripe**

1. Affirm lists marketplaces as restricted. Can CapeSwap, where people resell collectibles, use
   Affirm at all? What does the review need?
2. Klarna says consumers only and has its own list of banned businesses. Are private sellers on a
   marketplace allowed as the business behind the payment?
3. When a buyer disputes after the seller was paid, whose balance does Stripe take the money from?

**For you**

1. Is about 6% acceptable for Klarna and Affirm, given the 10% commission and no buyer fees?
2. Keep the 15 minute payment timer, or lengthen it for pay later?
3. Should pay later show while Family Mode is on?

## 10. Message for Sharetribe support

Fill in the two brackets and send.

> **Subject:** Can Klarna, Affirm or Cash App Pay be enabled for orders on our marketplace?
>
> Hi Sharetribe team,
>
> We run CapeSwap [marketplace name or ID in Console], a US-only marketplace in USD. We use the Web
> Template, the default purchase process and your Stripe integration.
>
> We would like to offer Klarna, Affirm and Cash App Pay for orders. Your action reference for
> `stripe-create-payment-intent-push` says two different things. The description names Affirm and
> Klarna among the supported methods. The `paymentMethodTypes` parameter lists only `alipay`,
> `bancontact`, `eps`, `giropay`, `ideal` and `p24`.
>
> 1. Can `klarna`, `affirm` or `cashapp` be passed in `paymentMethodTypes` today? If not, can you
>    enable them for our marketplace, and is there a cost or a date?
> 2. Sellers' Stripe accounts need `klarna_payments`, `affirm_payments` and `cashapp_payments`. Do
>    you request these on the accounts you create, or do we turn them on in our Stripe Dashboard?
>    What about sellers who already onboarded?
> 3. If a buyer approves the payment but never returns to our site, what is the supported way to
>    confirm the transaction from our server after a Stripe webhook?
> 4. Is the push payment created on behalf of the seller, the same way as card payments?
>
> Thank you, Brandon [last name], CapeSwap

## 11. What was not checked

- Sharetribe was not asked. Everything about them comes from the two pages in section 2, which show
  no date.
- Klarna's own list of banned businesses (a separate Stripe page) was not read.
- Who decides a Klarna dispute. Stripe's Klarna page does not say.
- How long a hold lasts for each method. Stripe's pages do not say, and Sharetribe would not use a
  hold anyway.
- Nothing was tried in Stripe test mode, because no code was written.
- The fee numbers are Stripe's published US prices on the day of the check, not the prices on your
  own account.
- Whose balance a dispute is taken from after the seller was paid. It is listed as a question for
  Stripe.
- That Stripe's fee comes out of CapeSwap's 10% is how Sharetribe's Stripe setup works for cards.
  The amounts in section 8 are worked out from the published prices, not read from real payments.
