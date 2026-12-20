# Sealed item protection (switch `SEALED_PROTECTION`): the purchase process with return steps

**Where it is (December 19, 2026):**

| Environment | Version | Alias                          | Notes                                                                                           |
| ----------- | ------- | ------------------------------ | ----------------------------------------------------------------------------------------------- |
| Dev         | 8       | `default-purchase/claims-1`    | This folder, pushed 10:51 PM. Staging starts new orders here.                                   |
| Dev         | 9       | `default-purchase/claims-test` | The minutes copy (`--test`): the return timers use 3 minutes for every day. Staging tests only. |
| Test        | none    |                                | Not pushed.                                                                                     |
| Live        | none    |                                | Not pushed. Only after Brandon's "yes".                                                         |

No existing alias moved: `release-1`, `offers-1`, `offers-2` and `klarna-1` keep their versions, and
orders already placed keep the steps they were placed under.

Staging (herodrop-staging-55jfd) runs with `SEALED_PROTECTION=true` and
`CLAIMS_FROM_PROCESS_VERSION=8`. The two test settings (`CLAIMS_PROCESS_ALIAS`,
`CLAIMS_TEST_PROCESS_VERSION`) were removed after the timer tests, so new staging orders use
`claims-1` with the real days. Orders placed on `claims-test` (version 9) keep its short timers.

## What is in this folder

- `default-purchase/process.edn`: `ext/klarna/default-purchase` (what Dev runs as version 7, alias
  `klarna-1`, which already has every step of the other aliases), plus the changes below. It is made
  by a script, so nothing else can differ.
- `default-purchase/templates/`: the 46 email templates of `ext/klarna`, plus 17 new
  `purchase-claim-*` emails for the return steps. The "shipped" and "delivered" emails get one line
  for sealed items: "Before you open it, start filming."
- `tools/make-claims-process.js`: the script that made the folder. `--test <dir>` writes the staging
  test copy (`default-purchase/claims-test`): the same file with 3 minutes for every day, so the
  timers can be tested in an afternoon. The test copy is never pushed to Live.

The test `server/api-util/capeswapClaims/process.test.js` checks the file on every test run: every
new step is there, goes from and to the right states, has the right actor, is server-only where it
must be, refunds only on refund steps and pays out only on payout steps. It also checks that every
email rule has its template, that the old 60-day claim timer is still there and that the commission
did not change.

## What changes for orders on this version

1. `mark-delivered` ("I've shipped this order"), `dispute` and `dispute-after-carrier-delivered`
   become **server only** (privileged). CapeSwap's server checks them first
   (`server/api/capeswapClaims.js`):
   - a factory sealed order ships only after every box photo is saved (Fix 2);
   - a claim on a factory sealed item needs the unboxing video link, except "never arrived" (Fix 1);
   - "never arrived" is refused when the carrier's tracking shows it delivered (Fix 1). A refused
     claim is not filed. The refusal is kept on the order so CapeSwap sees it.
2. An approved claim no longer cancels at once. It goes through the return steps (Fix 3).

## The new steps in plain words

Customer = buyer, provider = seller. "Server only" means a browser can not run it.

| Step                             | Who      | From → to                           | What it does                                                             | Server only |
| -------------------------------- | -------- | ----------------------------------- | ------------------------------------------------------------------------ | ----------- |
| `operator-approve-return`        | CapeSwap | disputed → return-label-due         | CapeSwap approves a return                                               |             |
| `add-return-label`               | Seller   | return-label-due → return-requested | The seller's prepaid label is sent to the buyer                          | Yes         |
| `operator-add-return-label`      | CapeSwap | return-label-due → return-requested | The same, for a label CapeSwap added                                     |             |
| `expire-return-label`            | Timer    | return-label-due → return-review    | No label in 2 days: CapeSwap decides                                     |             |
| `mark-return-shipped`            | Buyer    | return-requested → return-shipped   | The buyer shipped it, with carrier and tracking number                   | Yes         |
| `expire-return-shipping`         | Timer    | return-requested → received         | Not shipped in 5 days: the claim closes and the **seller is paid**       |             |
| `operator-mark-return-delivered` | CapeSwap | return-shipped → return-delivered   | Tracking shows the return delivered (CapeSwap's hourly check)            |             |
| `mark-return-received`           | Seller   | return-shipped → return-delivered   | The seller says it arrived before tracking did                           | Yes         |
| `expire-return-delivery`         | Timer    | return-shipped → return-review      | Not delivered in 21 days: CapeSwap decides                               |             |
| `refund-after-return-check`      | Seller   | return-delivered → canceled         | "It matches what I sent": the **buyer is refunded**                      | Yes         |
| `auto-refund-after-return-check` | Timer    | return-delivered → canceled         | No answer from the seller in 2 days: the **buyer is refunded**           |             |
| `decline-return`                 | Seller   | return-delivered → return-review    | "It doesn't match", with a video link or photos                          | Yes         |
| `operator-deny-after-return`     | CapeSwap | return-review → received            | Swap or damage by the buyer: the **seller is paid**, the buyer is banned |             |
| `operator-refund-after-return`   | CapeSwap | return-review → canceled            | CapeSwap decides for the buyer: the **buyer is refunded**                |             |
| `auto-refund-from-return-review` | Timer    | return-review → canceled            | Nobody decided in 14 days: the **buyer is refunded**                     |             |

New states: `return-label-due`, `return-requested`, `return-shipped`, `return-delivered`,
`return-review`. While an order is in any of them, the seller's payout stays on hold: the payout
only happens on a step into `received`.

The existing steps from `disputed` stay: `mark-received-from-disputed` (CapeSwap denies the claim,
the seller is paid), `cancel-from-disputed` (CapeSwap refunds without a return, for an item that
never arrived) and the 60-day `auto-cancel-from-disputed`.

## Money

- Refunds and payouts use only Sharetribe's own actions: `stripe-refund-payment` (full refund,
  `calculate-full-refund`) and `stripe-create-payout`. CapeSwap's server never creates a refund or a
  transfer itself.
- No price line, fee or commission changes. The 10% seller fee is the same.
- The seller pays for the return label outside CapeSwap (they buy it and upload it).

## How the website uses it

- While `SEALED_PROTECTION=true` and `CLAIMS_FROM_PROCESS_VERSION` is set to this version's number,
  every new purchase order starts on `default-purchase/claims-1` (card, Klarna, accepted offers and
  questions to the seller). The server decides; the browser can not choose.
- An order is on the new rules when its process version is at or above
  `CLAIMS_FROM_PROCESS_VERSION`. **Any later version of `default-purchase` must be built from this
  folder**, or orders on it would be treated as claims orders without having the steps.
- Staging can set `CLAIMS_PROCESS_ALIAS=default-purchase/claims-test` and
  `CLAIMS_TEST_PROCESS_VERSION` to use the minutes copy. Any other alias value is ignored.
- Switching `SEALED_PROTECTION` off sends new orders back to the old aliases. Orders already on this
  version keep working, because the server still knows the version number.

## Pushing it (Dev first, Live only after Brandon's "yes")

```
node ext/sealed-protection/tools/make-claims-process.js
sharetribe process push --process default-purchase --path ext/sealed-protection/default-purchase -m <marketplace>
sharetribe process create-alias --process default-purchase --version <new version> --alias claims-1 -m <marketplace>
```

Then pull it back and compare with this folder before setting `CLAIMS_FROM_PROCESS_VERSION`.

### Going live (each step only after Brandon's "yes")

1. Push this folder to Live and make the alias `claims-1` there, as above. Note the new version
   number.
2. Pull it back from Live and compare it with this folder.
3. On the production server (capeswap-production) set `CLAIMS_FROM_PROCESS_VERSION` to the Live
   version number and `SEALED_PROTECTION=true`. Never set `CLAIMS_PROCESS_ALIAS` there.
4. Production also needs the private photo storage (`PRIVATE_STORAGE_*`) for box photos, return
   photos and labels, and a live Shippo key for the return tracking watch. Without the storage, a
   sealed order can't be marked shipped (no box photos can be saved).
5. The Returns and refunds page is a Console page: change it in Live too (the same text as Dev and
   Test).
