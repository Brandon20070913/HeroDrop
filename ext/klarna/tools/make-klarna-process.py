#!/usr/bin/env python3
"""
Builds ext/klarna/default-purchase from ext/offers/default-purchase (what Sharetribe Dev runs
as default-purchase version 5, alias offers-2): the same file, plus the Klarna steps. Nothing
that exists is changed. Usage: make-klarna-process.py <repo-dir>

Before running it, check that the offers folder still is what Dev runs:
  sharetribe process pull --process default-purchase --alias offers-2 --path <folder> -m <dev>
  diff <folder>/process.edn ext/offers/default-purchase/process.edn   (comments and line
  breaks only)

Build "Klarna" (switch CHECKOUT_KLARNA): five steps and one state, with the three emails every
paid order sends. No new email template.
"""
import os
import shutil
import sys

REPO = sys.argv[1]
BASE = os.path.join(REPO, 'ext', 'offers', 'default-purchase')
OUT = os.path.join(REPO, 'ext', 'klarna', 'default-purchase')

# A buyer who went to Klarna has this long to finish there. (A card order has 15 minutes.)
KLARNA_PERIOD = 'PT30M'
WAITING = 'klarna-pending-payment'

CUSTOMER, PROVIDER, OPERATOR = 'customer', 'provider', 'operator'

A_PROTECTED = ':action/update-protected-data'
A_STOCK = ':action/create-pending-stock-reservation'
A_LINES = ':action/privileged-set-line-items'
# Sharetribe's own action for payment methods where the buyer approves on another site
A_PI_PUSH = ':action/stripe-create-payment-intent-push'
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
    rows = '\n    '.join('{:name %s}' % a for a in actions)
    lines.append('   :actions\n   [%s],' % rows)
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

# --- The buyer chose Klarna: the order starts, one unit is held, and Sharetribe makes the
# payment the buyer approves at Klarna. Privileged: CapeSwap's server builds the price lines,
# exactly as for a card order. ---
T.append(transition('request-klarna-payment', WAITING, CUSTOMER, None,
                    [A_PROTECTED, A_STOCK, A_LINES, A_PI_PUSH], privileged=True))

# --- The buyer approved at Klarna and came back: the order joins the normal flow at
# "purchased". Sharetribe's confirm action checks the payment itself. (For this kind of payment
# the capture action does nothing: the money is taken when the buyer approves. It is here
# because Sharetribe's own example keeps it.) ---
PAID = [A_STOCK_OK, A_PI_CONFIRM, A_PI_CAPTURE]
T.append(transition('confirm-klarna-payment', 'purchased', CUSTOMER, WAITING, PAID))
# --- The same, run by CapeSwap's server for a buyer who paid at Klarna and never came back ---
T.append(transition('operator-confirm-klarna-payment', 'purchased', OPERATOR, WAITING, PAID))

# --- Not finished in time: the payment is cancelled (or given back in full if it was made in
# the last moment) and the unit is free again. The same end as a card order that ran out. ---
UNDO = [A_REFUND_CALC, A_REFUND, A_STOCK_BACK]
T.append(transition('expire-klarna-payment', 'payment-expired', None, WAITING, UNDO,
                    at=after(WAITING, KLARNA_PERIOD)))
# --- CapeSwap's server ends it early: the buyer chose to pay another way, or support ended it ---
T.append(transition('cancel-klarna-payment', 'payment-expired', OPERATOR, WAITING, UNDO))

# The same three emails a normal paid order sends
for step, short in (('confirm-klarna-payment', 'klarna'),
                    ('operator-confirm-klarna-payment', 'klarna-operator')):
    N.append(notification('%s-order-receipt' % short, step, CUSTOMER, 'purchase-order-receipt',
                          at=after('purchased', 'PT15M')))
    N.append(notification('%s-purchase-new-order' % short, step, PROVIDER, 'purchase-new-order'))
    N.append(notification('%s-shipping-reminder' % short, step, PROVIDER,
                          'purchase-shipping-reminder', at=after('purchased', 'P3D')))

# ---------------------------------------------------------------------------------------------
# The file: the offers version, with the new steps added at the end of each list
# ---------------------------------------------------------------------------------------------
with open(os.path.join(BASE, 'process.edn')) as f:
    base = f.read()

END_OF_TRANSITIONS = '   :to :state/offer-closed}],\n :notifications\n'
END_OF_FILE = ']}'
assert base.count(END_OF_TRANSITIONS) == 1, 'the end of the steps was not found'
assert base.rstrip().endswith(END_OF_FILE), 'the end of the emails was not found'
assert 'klarna' not in base, 'the base already has Klarna steps'

MARK_T = '\n  ;; ===== CapeSwap Klarna (switch CHECKOUT_KLARNA): every step below is new =====\n'
MARK_N = '\n  ;; ===== CapeSwap Klarna (switch CHECKOUT_KLARNA): every email below is new =====\n'
HEADER = ''';; CapeSwap default-purchase with Klarna (switch CHECKOUT_KLARNA).
;;
;; This is ext/offers/default-purchase (Dev's default-purchase version 5, alias offers-2),
;; unchanged, plus the Klarna steps at the end of each list. It is made by a script
;; (ext/klarna/tools/make-klarna-process.py), so nothing above the two "CapeSwap Klarna" marks
;; differs from the offers version. It goes on Dev as a new version under the NEW alias
;; default-purchase/klarna-1. No existing alias moves.
;;
;; The Klarna steps in short (customer = buyer, operator = CapeSwap's server):
;;   request-klarna-payment            buyer chose Klarna: one unit is held and Sharetribe
;;                                     makes the payment           -> klarna-pending-payment
;;   confirm-klarna-payment            buyer approved at Klarna and came back -> purchased
;;   operator-confirm-klarna-payment   the same, for a buyer who paid and never came back
;;   expire-klarna-payment             not finished in 30 minutes  -> payment-expired
;;   cancel-klarna-payment             the buyer pays another way, or support ended it
;;                                                                  -> payment-expired
;;
;; From "purchased" on, a Klarna order is an order like any other.
;;
'''

body = base.rstrip()
body = body[: -len(END_OF_FILE)] + MARK_N + '\n'.join(N) + END_OF_FILE + '\n'
i = body.index(END_OF_TRANSITIONS)
cut = i + len('   :to :state/offer-closed}')
body = body[:cut] + MARK_T + '\n'.join(T) + body[cut:]

if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT)
with open(os.path.join(OUT, 'process.edn'), 'w') as f:
    f.write(HEADER + body)

# The offers version's email templates, byte for byte. Klarna adds none.
shutil.copytree(os.path.join(BASE, 'templates'), os.path.join(OUT, 'templates'))

print('new steps: %d, new emails: %d' % (len(T), len(N)))
