# Launch basics, Build 5: payout and report window after delivery

**MONEY RULE: prepared, not live.** Nothing in this folder has been pushed to Sharetribe, and the
website switch `LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED` is off. It stays that way until Brandon
says the developer review is done.

## Old flow and new flow

| | Today (old flow) | Build 5 (new flow) |
| --- | --- | --- |
| Seller marks it shipped | One button, no tracking number | Same button, but it first asks for the carrier and tracking number |
| How CapeSwap knows it arrived | The buyer taps "It arrived" (or never does) | CapeSwap's server asks Shippo about the tracking number every hour |
| Buyer's time to report a problem | 3 days from when the buyer taps "It arrived" | 3 days from when tracking shows it delivered |
| When the payout is sent | When the buyer marks it received, or 14 days after "shipped", whichever comes first | When the buyer marks it received, or 3 days after tracking shows it delivered |
| If tracking never shows "delivered" | (no tracking) | Today's timer: 14 days after "shipped" |
| Seller's order page | "You'll be paid about [date]" from the 14-day timer | "You'll be paid about [date]" from the delivery date (an estimate before that) |
| Buyer's order page | "It arrived" button, then the time left | "Report a problem by [date and time]" once tracking shows it delivered |
| Money to the bank | About 2 business days after the payout is sent | The same |

Fees, prices, the CapeSwap Guarantee and who can report what do not change.

## What is in this folder

- `default-purchase/process.edn`: Dev's `default-purchase` version 2, plus one new state
  (`carrier-delivered`) and five new steps. The header of the file lists them. A test checks
  that its `P3D` matches `afterDeliveryDays` in `src/config/configPayoutAfterDelivery.js` and the
  report window in `src/config/configCapeSwapGuarantee.js`, and that exactly two more steps send
  a payout than today (the buyer's "received" and the 3-day timer).
- `default-purchase/templates/`: Dev's 25 email templates as they are today, plus four new ones:
  - `purchase-order-carrier-delivered-customer`: "Report a problem by [date and time, New York
    time]".
  - `purchase-order-carrier-delivered-provider`: "Your payout is sent on [date]".
  - `purchase-order-auto-received-after-delivery-customer` and `-provider`: the "order complete"
    emails, without the "two weeks" sentence.
  - `purchase-new-order` (the sale email) gains one line: "Add the tracking number when you mark
    it shipped. You'll be paid about 3 days after tracking shows it delivered, plus about 2
    business days for your bank." It has no exact date because the order hasn't shipped yet.
  - CapeSwap labels, seller pays (December 16, 2026): the five seller emails that list the sale's
    price lines (`purchase-new-order`, `purchase-order-marked-as-received`,
    `purchase-order-auto-marked-as-received-provider`,
    `purchase-order-auto-received-after-delivery-provider`,
    `purchase-order-received-from-disputed-provider`) gain the "CapeSwap labels from earlier
    orders" line (`line-item/capeswap-labels`), so the lines add up to "You'll earn" when a sale
    paid for earlier labels. Orders without the line look the same.

## What the website does (only while the switch is on)

- `server/api/capeswapOrderTracking.js` (`POST /api/capeswap/order-tracking`): the seller saves
  the carrier and number. Saved in the order's `metadata.capeswapTracking` through the
  Integration API, so the buyer can't change it, and it works on any process version.
- `server/api-util/capeswapLaunchBasics/deliveryWatch.js`: every hour, looks at shipped
  `default-purchase` orders on the new version that have a USPS, UPS, FedEx or DHL Express
  number, asks Shippo, and on `DELIVERED` runs `transition/operator-mark-carrier-delivered`.
- `src/util/capeswapPayoutAfterDeliveryCore.js`: the dates on the order page.
- `src/containers/TransactionPage/ShipModal/`: the "Mark as shipped" window. After the number is
  saved and the order marked shipped, it sends the number to the buyer in the order chat, so the
  Shipping help card's own tracking box (fix #31) is left out on these orders and the seller types
  the number once.
- Orders on older process versions keep today's flow, even with the switch on: today's button,
  today's tracking box and today's dates. A setting tells the site which version is the first new
  one (below).

## Steps for the developer, after review (NOT run)

1. Shippo: make an account, copy a **test** key (starts `shippo_test_`) and set it as
   `SHIPPO_API_KEY` on the Render service. Test keys accept the numbers `SHIPPO_DELIVERED`,
   `SHIPPO_TRANSIT` and so on, with any carrier.
2. Preview the emails:
   `sharetribe notifications preview --marketplace <dev id> --template ext/launch-basics/default-purchase/templates/purchase-order-carrier-delivered-customer --context <sample context>`
   for each of the four new templates and the sale email.
3. Push the process to Dev:
   `sharetribe process push --process default-purchase --path ext/launch-basics/default-purchase --marketplace <dev id>`.
   It answers with the new version number (on Dev it will be 3).
4. Move the alias to it:
   `sharetribe process update-alias --process default-purchase --alias release-1 --version <new> --marketplace <dev id>`.
   From then on, new orders use it. Orders already placed keep their version.
5. On the Render service that reads that environment: `LAUNCH_PAYOUT_FROM_PROCESS_VERSION=<new>`
   and then `LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED=true`. Without the version number the switch
   stays off, whatever the other setting says.
6. Place a test order with Stripe test cards, mark it shipped with `SHIPPO_DELIVERED`, and wait
   up to an hour (the first look is 2 minutes after the server starts).
7. Each Sharetribe environment (Dev, Test, Live) numbers its versions itself, so steps 3 to 5 are
   repeated for each, with that environment's number.

## Things to look at in review

- **Late delivery can delay a payout.** If tracking shows delivered on day 13 after "shipped",
  the order leaves the 14-day timer and the payout is sent on day 16. The prepared process doesn't keep
  the earlier of the two. Rare, but a seller could notice; worth a look whether it should.
- **The 3 days start when CapeSwap notices**, up to an hour after Shippo knows, not at the
  carrier's own delivery time (`status_date` is read but not used). If the server is down for a
  day, the 3 days start later.
- **Dates in emails:** the buyer's email shows the report-by date and time in New York time
  (`set-timezone "America/New_York"`) with the time zone. The seller's shows the day the payout
  is sent (`delayed-transition.run-at`); email templates can't skip weekends, so the "about 2
  business days" is said in words.
- **The day-12 "mark it received" reminder** belongs to the `delivered` state; Sharetribe cancels
  it when the order moves to `carrier-delivered`. The buyer gets the "delivered, report by"
  email instead.
- **Tracking is saved in metadata, not as step parameters**, so no step takes unknown
  parameters.
- **Old pages and emails that state 14 days stay correct** for orders without tracking. The
  help pages and Ask CapeSwap swap their payout sentence only while the switch is on.
- The hourly look reads at most 20 pages of 100 shipped orders.
