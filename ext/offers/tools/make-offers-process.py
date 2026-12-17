#!/usr/bin/env python3
"""
Builds ext/offers/default-purchase from Dev's live default-purchase (version 3, pulled with
the Sharetribe command line tool): the same file, plus the offer steps. Nothing that exists
is changed. Usage: make-offers-process.py <pulled-dir> <repo-dir>

Build 6 (OFFERS) is version 4 on Dev, alias offers-1. Build 6B (OFFERS_AUTOPAY) adds one step,
autopay-offer, and holds two "accepted" emails back for a minute: that is version 5, alias
offers-2. This script writes the Build 6B file.
"""
import os
import shutil
import sys

PULLED, REPO = sys.argv[1], sys.argv[2]
OUT = os.path.join(REPO, 'ext', 'offers', 'default-purchase')

OFFER_PERIOD = 'PT24H'      # an offer or a counter lasts 24 hours
HOLD_PERIOD = 'PT24H'       # an accepted offer is held 24 hours
REMIND_PERIOD = 'PT22H'     # the reminder goes out 2 hours before the end
AUTOPAY_WAIT = 'PT1M'       # Build 6B: the "accepted" email waits this long for the automatic payment
ROUNDS = (1, 2, 3)

CUSTOMER, PROVIDER, OPERATOR = 'customer', 'provider', 'operator'

A_STOCK = ':action/create-pending-stock-reservation'
A_LINES = ':action/privileged-set-line-items'
A_META = ':action/privileged-update-metadata'
A_PROTECTED = ':action/update-protected-data'
A_PI = ':action/stripe-create-payment-intent'
# Build 6B: the buyer's saved card is charged without the buyer (Sharetribe makes the payment and
# confirms it in one go, so no confirm action follows)
A_PI_SAVED_CARD = (A_PI, '{:use-customer-default-payment-method? true}')
A_STOCK_OK = ':action/accept-stock-reservation'
A_STOCK_BACK = ':action/decline-stock-reservation'
A_PI_CONFIRM = ':action/stripe-confirm-payment-intent'
A_PI_CAPTURE = ':action/stripe-capture-payment-intent'
A_REFUND_CALC = ':action/calculate-full-refund'
A_REFUND = ':action/stripe-refund-payment'


def after(state, period):
    return ('{:fn/plus\n    [{:fn/timepoint [:time/first-entered-state :state/%s]}\n'
            '     {:fn/period ["%s"]}]}' % (state, period))


def transition(name, to, actor=None, frm=None, actions=(), privileged=False, at=None):
    lines = ['  {:name :transition/%s,' % name]
    if actor:
        lines.append('   :actor :actor.role/%s,' % actor)
    if privileged:
        lines.append('   :privileged? true,')
    if at:
        lines.append('   :at\n   %s,' % at)
    if actions:
        # An action is a name, or (name, config)
        rows = '\n    '.join(
            '{:name %s}' % a if isinstance(a, str) else '{:name %s, :config %s}' % a for a in actions)
        lines.append('   :actions\n   [%s],' % rows)
    else:
        lines.append('   :actions [],')
    if frm:
        lines.append('   :from :state/%s,' % frm)
    lines.append('   :to :state/%s}' % to)
    return '\n'.join(lines)


def notification(name, on, to, template, at=None):
    lines = ['  {:name :notification/%s,' % name, '   :on :transition/%s,' % on]
    if at:
        lines.append('   :at\n   %s,' % at)
    lines.append('   :to :actor.role/%s,' % to)
    lines.append('   :template :%s}' % template)
    return '\n'.join(lines)


T, N = [], []


def accepted_mail(on, buyer_did_it=False, autopay_may_follow=False):
    """Both sides hear about an accepted offer; the buyer is reminded 2 hours before the hold ends.

    Build 6B: where an automatic payment may follow (the buyer's own amount was accepted), the
    "accepted" emails wait a minute. Sharetribe drops a waiting email when the order moves on,
    so a buyer whose card was charged gets "accepted and paid" only, not "pay by" first.
    """
    wait = after('offer-accepted', AUTOPAY_WAIT) if autopay_may_follow else None
    N.append(notification('%s-to-customer' % on, on, CUSTOMER, 'purchase-offer-accepted-to-customer',
                          at=wait))
    N.append(notification('%s-hold-reminder' % on, on, CUSTOMER,
                          'purchase-offer-hold-reminder-to-customer',
                          at=after('offer-accepted', REMIND_PERIOD)))
    if buyer_did_it:
        N.append(notification('%s-to-provider' % on, on, PROVIDER,
                              'purchase-offer-accepted-to-provider', at=wait))


def buyer_amount(n, frm):
    """The buyer names an amount: the first offer, or an answer to the seller's counter."""
    offer, state = 'make-offer-%d' % n, 'offer-%d-pending' % n
    T.append(transition(offer, state, CUSTOMER, frm, [A_LINES, A_META], privileged=True))
    N.append(notification('%s-to-provider' % offer, offer, PROVIDER, 'purchase-offer-new-to-provider'))
    N.append(notification('%s-reminder' % offer, offer, PROVIDER, 'purchase-offer-reminder-to-provider',
                          at=after(state, REMIND_PERIOD)))
    # The seller's hidden "accept at or above" amount
    auto = '%s-auto-accept' % offer
    T.append(transition(auto, 'offer-accepted', CUSTOMER, frm, [A_STOCK, A_LINES, A_META],
                        privileged=True))
    accepted_mail(auto, buyer_did_it=True, autopay_may_follow=True)
    # The seller's hidden "decline below" amount
    auto = '%s-auto-decline' % offer
    T.append(transition(auto, 'offer-declined', CUSTOMER, frm, [A_LINES, A_META], privileged=True))
    N.append(notification('%s-to-customer' % auto, auto, CUSTOMER, 'purchase-offer-declined-to-customer'))


for n in ROUNDS:
    offer_state, counter_state = 'offer-%d-pending' % n, 'counter-%d-pending' % n

    # --- The buyer's amount of this round ---
    buyer_amount(n, None if n == 1 else 'counter-%d-pending' % (n - 1))

    # --- The seller answers it ---
    name = 'accept-offer-%d' % n
    T.append(transition(name, 'offer-accepted', PROVIDER, offer_state, [A_STOCK, A_META],
                        privileged=True))
    accepted_mail(name, autopay_may_follow=True)

    name = 'decline-offer-%d' % n
    T.append(transition(name, 'offer-declined', PROVIDER, offer_state))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-declined-to-customer'))

    name = 'counter-offer-%d' % n
    T.append(transition(name, counter_state, PROVIDER, offer_state, [A_LINES, A_META],
                        privileged=True))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-counter-to-customer'))
    N.append(notification('%s-reminder' % name, name, CUSTOMER, 'purchase-offer-reminder-to-customer',
                          at=after(counter_state, REMIND_PERIOD)))

    name = 'withdraw-offer-%d' % n
    T.append(transition(name, 'offer-withdrawn', CUSTOMER, offer_state))
    N.append(notification('%s-to-provider' % name, name, PROVIDER, 'purchase-offer-withdrawn-to-provider'))

    name = 'expire-offer-%d' % n
    T.append(transition(name, 'offer-expired', None, offer_state, at=after(offer_state, OFFER_PERIOD)))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-expired-to-customer'))
    N.append(notification('%s-to-provider' % name, name, PROVIDER, 'purchase-offer-expired-to-provider'))

    name = 'close-offer-%d' % n
    T.append(transition(name, 'offer-closed', OPERATOR, offer_state))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-closed-to-customer'))

    # --- The buyer answers the seller's counter ---
    name = 'accept-counter-%d' % n
    T.append(transition(name, 'offer-accepted', CUSTOMER, counter_state, [A_STOCK, A_META],
                        privileged=True))
    accepted_mail(name, buyer_did_it=True)

    name = 'decline-counter-%d' % n
    T.append(transition(name, 'offer-declined', CUSTOMER, counter_state))
    N.append(notification('%s-to-provider' % name, name, PROVIDER, 'purchase-offer-declined-to-provider'))

    name = 'expire-counter-%d' % n
    T.append(transition(name, 'offer-expired', None, counter_state,
                        at=after(counter_state, OFFER_PERIOD)))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-expired-to-customer'))
    N.append(notification('%s-to-provider' % name, name, PROVIDER, 'purchase-offer-expired-to-provider'))

    name = 'close-counter-%d' % n
    T.append(transition(name, 'offer-closed', OPERATOR, counter_state))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-closed-to-customer'))

# --- An accepted offer: the item is held for this buyer, who pays and joins the normal flow ---
T.append(transition('request-payment-for-offer', 'offer-pending-payment', CUSTOMER, 'offer-accepted',
                    [A_PROTECTED, A_LINES, A_PI], privileged=True))
T.append(transition('confirm-offer-payment', 'purchased', CUSTOMER, 'offer-pending-payment',
                    [A_STOCK_OK, A_PI_CONFIRM, A_PI_CAPTURE]))
# A buyer who opened the payment and left still gets the 2-hour reminder. It is skipped when
# less than 2 hours were left at that moment.
N.append(notification('request-payment-for-offer-hold-reminder', 'request-payment-for-offer', CUSTOMER,
                      'purchase-offer-hold-reminder-to-customer',
                      at='{:fn/ignore-if-past\n    [%s]}' % after('offer-accepted', REMIND_PERIOD)))
# The same three emails a normal paid order sends
N.append(notification('offer-order-receipt', 'confirm-offer-payment', CUSTOMER, 'purchase-order-receipt',
                      at=after('purchased', 'PT15M')))
N.append(notification('offer-purchase-new-order', 'confirm-offer-payment', PROVIDER,
                      'purchase-new-order'))
N.append(notification('offer-shipping-reminder', 'confirm-offer-payment', PROVIDER,
                      'purchase-shipping-reminder', at=after('purchased', 'P3D')))

# --- Build 6B (OFFERS_AUTOPAY): "Pay automatically if the seller accepts" ---
# CapeSwap's server runs this right after the accept step, for a buyer who ticked the box. It
# saves the address, sets the lines, takes the held unit, charges the buyer's saved card and
# captures it: the same end as confirm-offer-payment. If the bank declines or asks for a check,
# Sharetribe refuses the whole step, nothing changes, and the offer stays on its 24-hour hold.
T.append(transition('autopay-offer', 'purchased', OPERATOR, 'offer-accepted',
                    [A_PROTECTED, A_LINES, A_STOCK_OK, A_PI_SAVED_CARD, A_PI_CAPTURE],
                    privileged=True))
N.append(notification('autopay-offer-to-customer', 'autopay-offer', CUSTOMER,
                      'purchase-offer-autopaid-to-customer'))
N.append(notification('autopay-order-receipt', 'autopay-offer', CUSTOMER, 'purchase-order-receipt',
                      at=after('purchased', 'PT15M')))
N.append(notification('autopay-purchase-new-order', 'autopay-offer', PROVIDER, 'purchase-new-order'))
N.append(notification('autopay-shipping-reminder', 'autopay-offer', PROVIDER,
                      'purchase-shipping-reminder', at=after('purchased', 'P3D')))

hold_end = after('offer-accepted', HOLD_PERIOD)
for name, frm, actions in (
    ('expire-offer-hold', 'offer-accepted', [A_STOCK_BACK]),
    ('expire-offer-payment', 'offer-pending-payment', [A_REFUND_CALC, A_REFUND, A_STOCK_BACK]),
):
    T.append(transition(name, 'offer-hold-expired', None, frm, actions, at=hold_end))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER,
                          'purchase-offer-hold-expired-to-customer'))
    N.append(notification('%s-to-provider' % name, name, PROVIDER,
                          'purchase-offer-hold-expired-to-provider'))

# CapeSwap support can end a hold
for name, frm, actions in (
    ('cancel-offer-hold', 'offer-accepted', [A_STOCK_BACK]),
    ('cancel-offer-payment', 'offer-pending-payment', [A_REFUND_CALC, A_REFUND, A_STOCK_BACK]),
):
    T.append(transition(name, 'offer-closed', OPERATOR, frm, actions))
    N.append(notification('%s-to-customer' % name, name, CUSTOMER, 'purchase-offer-closed-to-customer'))
    N.append(notification('%s-to-provider' % name, name, PROVIDER, 'purchase-offer-closed-to-provider'))

# ---------------------------------------------------------------------------------------------
# The file: Dev's version 3, with the new steps added at the end of each list
# ---------------------------------------------------------------------------------------------
with open(os.path.join(PULLED, 'process.edn')) as f:
    base = f.read()

END_OF_TRANSITIONS = '   :to :state/reviewed}],\n :notifications\n'
END_OF_NOTIFICATIONS = '   :template :purchase-review-by-other-party-published}]}'
assert base.count(END_OF_TRANSITIONS) == 1, 'the end of the steps was not found'
assert base.rstrip().endswith(END_OF_NOTIFICATIONS), 'the end of the emails was not found'

MARK_T = '\n  ;; ===== CapeSwap offers (Build 6, OFFERS): every step below is new =====\n'
MARK_N = '\n  ;; ===== CapeSwap offers (Build 6, OFFERS): every email below is new =====\n'
HEADER = ''';; CapeSwap default-purchase with offers (Build 6, switch OFFERS).
;;
;; This is Dev's default-purchase version 3 (alias release-1), unchanged, plus the offer steps
;; at the end of each list. It is made by a script from the pulled version, so nothing above
;; the two "CapeSwap offers" marks differs from what Dev runs today.
;;
;; On Dev: Build 6 is version 4, alias default-purchase/offers-1. This file is Build 6B (switch
;; OFFERS_AUTOPAY): the same, plus the step autopay-offer, and the "accepted" emails of a
;; buyer's own amount wait one minute. It is version 5, alias default-purchase/offers-2. Alias
;; release-1 (normal orders) stays where it is.
;;
;; The offer steps in short (customer = buyer, provider = seller):
;;   make-offer-1                 buyer names an amount                -> offer-1-pending
;;   accept / decline / counter   seller answers within 24 hours       -> offer-accepted,
;;                                                                        offer-declined, counter-1-pending
;;   accept / decline / make-offer-2   buyer answers the counter       -> ... up to 3 rounds
;;   withdraw-offer-N             buyer takes the offer back           -> offer-withdrawn
;;   expire-offer-N, expire-counter-N   no answer in 24 hours          -> offer-expired
;;   close-offer-N, close-counter-N     CapeSwap: item sold or closed  -> offer-closed
;;   offer-accepted               one unit is held for this buyer for 24 hours
;;   request-payment-for-offer, confirm-offer-payment   buyer pays     -> purchased (normal flow)
;;   autopay-offer                CapeSwap, for a buyer who chose "Pay automatically if the
;;                                seller accepts": the saved card is charged -> purchased
;;   expire-offer-hold, expire-offer-payment   not paid in 24 hours    -> offer-hold-expired
;;
;; Every step that sets a price or holds stock is privileged: only CapeSwap's server can run
;; it, after checking the amount and building the price lines.
'''

new_t = MARK_T + '\n'.join(T)
new_n = MARK_N + '\n'.join(N)
body = base.rstrip()
body = body[: -len(']}')] + new_n + ']}\n'
i = body.index(END_OF_TRANSITIONS)
cut = i + len('   :to :state/reviewed}')
body = body[:cut] + new_t + body[cut:]

if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT)
with open(os.path.join(OUT, 'process.edn'), 'w') as f:
    f.write(HEADER + body)

# Dev's own email templates, byte for byte
shutil.copytree(os.path.join(PULLED, 'templates'), os.path.join(OUT, 'templates'))

print('new steps: %d, new emails: %d' % (len(T), len(N)))
templates = sorted({line.split(':template :')[1].rstrip('}') for line in '\n'.join(N).split('\n')
                    if ':template :' in line})
print('\n'.join(templates))
