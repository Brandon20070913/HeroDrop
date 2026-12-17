# PayPal and Venmo for orders: the real routes

Checked on December 16, 2026 (Build 4 of the checkout, price, offers and alerts job). This is a
write-up only. No code, no process and no setting was changed.

## Short answer

- **Recommendation for the January 20 opening: no-go.** Open with cards, Apple Pay and Google Pay.
  Decide on PayPal and Venmo after the opening, once PayPal and your lawyer have answered the
  questions at the end.
- **There is only one real route:** PayPal's own product for marketplaces, running next to Stripe.
  The other routes are closed (section 1).
- **It is a second payment system, not a button.** Orders paid with PayPal would not go through
  Sharetribe's Stripe steps at all. Holding the money, paying the seller, refunds and the CapeSwap
  Guarantee would each have to be built again for PayPal.
- **PayPal has to approve CapeSwap first.** Its pages give no time for that.
- **Every seller would have to connect a PayPal account,** on top of the Stripe payout account they
  already set up.
- **It costs more.** 3.49% plus 49 cents for PayPal or Venmo, against 2.9% plus 30 cents for a card.
- **Venmo is not a sure thing even then.** PayPal's page says Venmo for marketplaces is open only to
  partners PayPal selects.

Why no-go for January 20: there are 35 days left, over the holidays. This would be the largest build
in the job, it needs PayPal's approval, a developer review and a lawyer review, and Builds 5 to 8
are still to come.

## 1. The routes

| Route                                                       | Open? | Why                                                                                                                                                                           |
| ----------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. PayPal through Stripe                                    | No    | Stripe's page lists the countries a business must be in. They are all in Europe. The United States is not on the list. It also does not work with the way Sharetribe charges. |
| B. PayPal's marketplace product, next to Stripe             | Yes   | The one real route. Sharetribe's own guide names it as an example of a second payment provider. Everything is custom work. Sections 2 to 7 are about this route.              |
| C. Braintree (a PayPal company) for marketplaces            | No    | Its page says it is not compatible with PayPal. It needs special approval. The Venmo page does not say whether Venmo works with it.                                           |
| D. CapeSwap takes the money itself and pays sellers by hand | No    | CapeSwap would be holding other people's money. Sharetribe's guide warns about the legal, accounting and liability risk. It also breaks ground rule 5 of this job.            |
| E. No PayPal or Venmo button at the opening                 | Yes   | The recommended route for January 20. See section 8 for what buyers can still do.                                                                                             |

Your two statements are confirmed. Stripe's PayPal is not for US businesses, and Sharetribe supports
only Stripe out of the box. Stripe's PayPal page does not mention Venmo at all.

## 2. Route B in plain words

PayPal has a product for marketplaces. Its developer pages call it "multiparty" and the product is
named PayPal Complete Payments.

- The buyer presses a PayPal or Venmo button at checkout and pays inside PayPal's window.
- The seller is the one who receives the payment, into their own PayPal account.
- CapeSwap's share is set on each order and goes to CapeSwap's PayPal account. PayPal moves it to
  CapeSwap's bank the next day.
- PayPal can hold the buyer's money before the seller gets it. PayPal calls this delayed
  disbursement. CapeSwap's server tells PayPal when to release it. **PayPal releases it to the
  seller by itself after 28 days, whatever happened.**
- CapeSwap never holds the money itself.

None of this goes through Sharetribe's Stripe steps. Sharetribe would still hold the listing, the
order, the stock and the messages. The money part would be CapeSwap's own code talking to PayPal.

## 3. What sellers would have to do

1. Have a PayPal account, or open one. PayPal's table for the United States allows both business
   accounts and personal accounts for this, as long as the seller connects before the first sale.
2. Press a new "Connect PayPal" step on CapeSwap, sign in at PayPal, and give CapeSwap permission.
3. Confirm their email with PayPal. PayPal runs its own checks on the seller.
4. Keep their Stripe payout account too. Card, Apple Pay and Google Pay orders still pay out through
   Stripe.
5. Get PayPal money in their PayPal balance, not in their bank. Moving it to the bank is their own
   step.
6. Handle PayPal disputes themselves, in PayPal's own resolution pages (section 5).

A listing from a seller who has not connected PayPal could not show the PayPal or Venmo button. So
some items would have the button and some would not.

## 4. Payouts and refunds

|                              | With cards today (Stripe through Sharetribe)                  | With PayPal (route B)                                                                                                          |
| ---------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Who holds the money          | Stripe, under Sharetribe's steps                              | PayPal, with delayed disbursement                                                                                              |
| When the seller is paid      | When the order is marked received, or when the timer runs out | When CapeSwap's server tells PayPal, at the same two moments. This has to be built.                                            |
| Longest hold                 | Set by CapeSwap's process                                     | 28 days. Then PayPal pays the seller by itself.                                                                                |
| Where the seller's money is  | Their bank account                                            | Their PayPal balance                                                                                                           |
| Refund before seller is paid | Full refund by a process step                                 | CapeSwap's server asks PayPal to refund for the seller. Full or part refunds are possible.                                     |
| Refund after seller is paid  | Not possible in the process                                   | Possible at PayPal, but the money has to come back from the seller. PayPal's pages do not say what happens if it is not there. |
| Fee on a refund              | Stripe keeps its fee                                          | PayPal keeps its fee too. Giving back CapeSwap's own share in a refund must be switched on by PayPal.                          |

**The 28 day limit matters.** A normal order is done long before day 28. A disputed order may not
be. If a Guarantee case is still open on day 28, PayPal pays the seller anyway. After that a refund
depends on getting the money back from the seller.

## 5. Disputes

- A PayPal buyer can open a dispute with PayPal for 180 days. That is much longer than the time
  before a seller is paid.
- PayPal's pages say sellers handle their own disputes in PayPal's resolution pages, and that the
  seller carries the loss. PayPal holds the disputed money until it decides.
- PayPal's fee page lists a dispute fee of $15 (or $30 for sellers with many disputes) and a \$20
  fee for a card chargeback.
- The page for marketplace disputes did not load (not found), so whether CapeSwap can see and answer
  a seller's disputes is not known. It is a question for PayPal.

So a PayPal order has two places where a buyer can complain: CapeSwap and PayPal. Today there is
one.

## 6. What it means for the CapeSwap Guarantee

This section is about how the money would move. It is not Guarantee wording. Any change to what
buyers or sellers are told needs your lawyer.

1. **Two protections side by side.** PayPal has its own buyer protection. A buyer could ask CapeSwap
   and PayPal for the same money. The site would need a way to see PayPal disputes and to stop a
   second refund.
2. **The Guarantee could run out of held money.** Because of the 28 day limit (section 4).
3. **A late PayPal dispute falls on the seller.** A dispute opened months after the sale comes out
   of the seller's PayPal account, not out of held money. Sellers would need to be told this before
   they connect.
4. **Who loses PayPal's fee on a refund is open.** On PayPal the seller receives the payment and
   pays PayPal's fee. Whether a fee is charged when an order is refunded before the money is
   released is a question for PayPal. If it is, either the seller or CapeSwap loses it on every
   Guarantee refund.
5. **The buyer rules need a decision.** Does a PayPal dispute count as a failed deal? That is your
   call, with your lawyer.
6. **Proof.** The shipping photo and delivery record CapeSwap keeps would be the evidence in a
   PayPal dispute, but the seller would be the one sending it to PayPal.

**For your lawyer** (placeholders, not wording)

- [PLACEHOLDER: which protection applies first on a PayPal order, the CapeSwap Guarantee or PayPal's
  own?]
- [PLACEHOLDER: what are sellers told about PayPal disputes up to 180 days after a sale?]
- [PLACEHOLDER: who bears PayPal's fee when a Guarantee refund is made?]

## 7. Rough fees and the size of the build

### Fees

From PayPal's US merchant fees page (last updated November 4, 2026) and Stripe's US pricing. These
are the standard published prices. A marketplace may get different prices from PayPal. That was not
checked.

| How the buyer pays                | Fee per paid order |
| --------------------------------- | ------------------ |
| Card, Apple Pay, Google Pay today | 2.9% + \$0.30      |
| PayPal button                     | 3.49% + \$0.49     |
| Venmo button                      | 3.49% + \$0.49     |
| Card typed into PayPal's own form | 2.99% + \$0.49     |
| PayPal Pay Later                  | 4.99% + \$0.49     |

On PayPal the fee comes out of the seller's side. To pay the seller the same as on a card order,
CapeSwap would have to take a smaller share. This is what would be left of CapeSwap's 10%:

| Order                    | CapeSwap's 10% | Card today: fee, then what is left | PayPal or Venmo: fee, then what is left |
| ------------------------ | -------------- | ---------------------------------- | --------------------------------------- |
| $50 item + $5 shipping   | \$5.00         | $1.90, leaves $3.10                | $2.41, leaves $2.59                     |
| $100 item + $5 shipping  | \$10.00        | $3.35, leaves $6.65                | $4.15, leaves $5.85                     |
| $250 item + $10 shipping | \$25.00        | $7.84, leaves $17.16               | $9.56, leaves $15.44                    |

The other choice is that sellers get a little less on PayPal orders. That changes what a seller is
paid, so it is a decision for you and your lawyer, and it touches the Fees page.

PayPal's pages show no price for applying. Whether there is a monthly or setup cost is a question
for PayPal. Nothing was signed up for.

### Size of the build

It would be larger than everything built so far in this job put together. The parts:

1. **Your steps first.** A PayPal business account for CapeSwap, PayPal's form for marketplaces, and
   PayPal's approval. Testing in PayPal's test mode is allowed before approval. Going live is not.
2. **Seller connect.** A "Connect PayPal" step, storing each seller's PayPal ID, and checks that the
   seller can still receive money.
3. **Checkout.** PayPal and Venmo buttons that show only when the seller is connected. The order
   must carry the same total, shipping, address and discount rules as a card order. PayPal's script
   needs new hosts in the site's content rule.
4. **A new version of the purchase process.** Payment steps for PayPal that do not use Stripe, a
   held state, release and refund steps. Per ground rule 4 this is a new version under a new alias
   in the test environment, with the diff shown to you first. Build 6 (offers) also changes the
   process, so they should be planned together.
5. **Server work.** Release the money when the order completes and always before day 28. Refund on
   cancel. Listen to PayPal's notices for payments, refunds and disputes.
6. **Disputes and the Guarantee.** A way for you to see PayPal disputes and stop a second refund.
7. **Everything that reads how an order was paid.** Order pages, receipts, emails, sales records,
   the label cost taken from a payout, rewards and promo codes, and the admin tools.
8. **A switch, default off, and tests.** Because it changes how people pay and get paid, it stays
   off until the developer review is done.

I cannot give a reliable number of days until PayPal answers the questions below. The answers on
Venmo, on personal accounts and on the 28 days change the size.

**Ground rule 5.** That rule says orders must not move money outside Sharetribe's Stripe steps,
because payouts, refunds and the Guarantee depend on them. Route B is exactly that: a second money
flow outside those steps. So saying yes to route B later also means changing that rule on purpose.

## 8. What buyers can do on January 20 without it

- Pay with any card, and with Apple Pay or Google Pay once those are live (Build 2).
- Debit and credit cards that PayPal and Venmo issue are ordinary Mastercard and Visa cards. They
  should work in the card form like any other card. This was not tried.

## 9. Recommendation

**No-go for January 20.** Route E for the opening.

**After the opening, if you still want it:** the first steps are yours, not code.

1. Send PayPal the questions below through its form for marketplaces.
2. Give your lawyer the questions below.
3. Decide when both have answered. If Venmo is the main reason and PayPal does not select CapeSwap
   for Venmo, the case for building it is much weaker.

## 10. Questions for PayPal

1. Can CapeSwap be approved for PayPal Complete Payments as a marketplace? It is US only, in USD,
   and private people resell collectibles (comics, toys, trading cards). How long does approval
   take, and is there any setup cost, monthly cost or minimum volume?
2. Can sellers with a personal PayPal account receive payments with delayed disbursement and a
   partner fee, or do they need a business account?
3. Is Pay with Venmo open to CapeSwap as a marketplace? Does it work with delayed disbursement and a
   partner fee? Are there amount limits?
4. Is 28 days a hard limit for delayed disbursement? What happens to an order with an open dispute
   on day 28?
5. If a payment is refunded before it is released to the seller, is PayPal's fee still charged, and
   to whom?
6. Which rate applies to our sellers, and is there separate pricing for marketplaces?
7. If a refund is needed after the seller was paid and the seller's balance is empty, who pays?
8. Can the marketplace see and answer disputes for its sellers? Who pays the dispute fee?
9. Does Seller Protection cover shipped collectibles, and what proof of delivery does it need?
10. Does PayPal place its own holds on new sellers' money, on top of delayed disbursement?
11. Who sends sellers their tax forms for PayPal orders?
12. Are any kinds of items restricted, such as trading cards or pre-orders?
13. Can PayPal Pay Later be turned off, so buyers are not shown pay later offers?

## 11. Questions for your lawyer

1. Does any route make CapeSwap a holder or mover of other people's money in a way that needs a
   state or federal license? This matters most for route D, and for telling PayPal when to release
   held money in route B.
2. What does PayPal's partner agreement make CapeSwap liable for: sellers' losses, negative
   balances, fraud?
3. With two payment systems, how should the Guarantee, the Buyer rules and the Fees page read? Who
   bears PayPal's fee on a refund?
4. What must sellers agree to before they connect PayPal, given disputes up to 180 days after a
   sale?
5. Tax forms and sales tax with two payment companies: who reports what?
6. Does the privacy policy need a change, since buyer and seller details would go to PayPal?
7. Family Mode: are there age rules for PayPal and Venmo that CapeSwap must respect at checkout?

## 12. Where this comes from

Pages read on December 16, 2026:

- Stripe, PayPal payments: https://docs.stripe.com/payments/paypal
- Sharetribe, payments overview:
  https://www.sharetribe.com/docs/concepts/payments/payments-overview/
- Sharetribe, third-party payment gateways:
  https://www.sharetribe.com/docs/how-to/payments/how-to-integrate-3rd-party-payment-gateway/
- PayPal, multiparty overview and getting started: https://developer.paypal.com/docs/multiparty/
- PayPal, seller onboarding: https://developer.paypal.com/docs/multiparty/seller-onboarding/
- PayPal, delayed disbursement:
  https://developer.paypal.com/docs/multiparty/checkout/delayed-disbursement/
- PayPal, refunds: https://developer.paypal.com/docs/multiparty/issue-refund/
- PayPal, disputes: https://developer.paypal.com/docs/disputes/
- PayPal, Pay with Venmo for marketplaces:
  https://developer.paypal.com/docs/multiparty/checkout/pay-with-venmo/
- PayPal, US merchant fees: https://www.paypal.com/us/business/paypal-business-fees
- Braintree, marketplace and Venmo:
  https://developer.paypal.com/braintree/docs/guides/braintree-marketplace/overview

## 13. What was not checked

- PayPal was not asked. Nothing was applied for and no account was opened.
- How long PayPal's approval takes, and whether it costs anything. The pages do not say.
- PayPal's page for marketplace disputes did not load. The general disputes page was read instead.
- Whether Venmo works with delayed disbursement and a partner fee. The Venmo page does not say.
- Whether PayPal's fee is charged on an order refunded before release.
- Prices for marketplaces. Only the standard published prices were read.
- PayPal's and Venmo's own rules for buyers and sellers, and PayPal's partner agreement.
- Nothing was tried in PayPal's test mode, because no code was written.
- That PayPal and Venmo cards work in the card form. It follows from how cards work, but it was not
  tried.
- No number of days is given for the build. It depends on PayPal's answers.
