#!/usr/bin/env python3
"""
Writes the 17 new offer emails into ext/offers/default-purchase/templates, in the same layout
as Dev's own order emails. Wording keys start with "CapeSwapEmails.Offers." so Console's email
texts can change them later. Usage: make-offer-emails.py <repo-dir>
"""
import os
import sys

OUT = os.path.join(sys.argv[1], 'ext', 'offers', 'default-purchase', 'templates')

P = 'font-size:16px;line-height:1.4;margin:16px 0;color:#484848'
BRAND = '{{asset "design/branding.json" "marketplaceColors.notificationPrimaryButton" "#6938EF"}}'
DATE = '{date,date,::MMMdjmmz}'
MONEY = '{amount,number,::.00} {currency}'


def t(key, text, **params):
    args = ''.join(' %s=%s' % (name, value) for name, value in params.items())
    return '{{t "CapeSwapEmails.Offers.%s" "%s"%s}}' % (key, text, args)


def para(key, text, bold=False, **params):
    style = P + (';font-weight:700' if bold else '')
    return '                <p style="%s">%s</p>' % (style, t(key, text, **params))


def by_deadline(key, text, bold=True):
    """A line with the time the next automatic step runs (the end of the offer or the hold)."""
    style = P + (';font-weight:700' if bold else '')
    return ('                {{#if delayed-transition.run-at}}\n'
            '                <p style="%s">%s</p>\n'
            '                {{/if}}' % (style, t(key, text, date='delayed-transition.run-at')))


def amount_line(key, text):
    """The amount on the table: the item line of the order, which the server sets."""
    return ('                {{#each tx-line-items}}{{#eq "line-item/item" code}}'
            '<p style="%s;font-weight:700">%s</p>{{/eq}}{{/each}}'
            % (P, t(key, text, amount='line-total.amount', currency='line-total.currency')))


OFFER_AMOUNT = amount_line('Amount', 'Offer: %s' % MONEY)
COUNTER_AMOUNT = amount_line('CounterAmount', 'Counter offer: %s' % MONEY)
ACCEPTED_AMOUNT = amount_line('AcceptedAmount', 'Accepted price: %s' % MONEY)
BUYER_TOTAL = para('BuyerTotal', 'Your total with the listed shipping: %s' % MONEY,
                   amount='payin-total.amount', currency='payin-total.currency')
SELLER_EARNS = para('SellerEarns', "You'd earn %s after the CapeSwap fee, with shipping." % MONEY,
                    amount='payout-total.amount', currency='payout-total.currency')
TITLE = 'listingTitle=listing.title'
FAILED_DEAL = para('FailedDealWarning',
                   "If you don't pay in time, the hold ends and it counts as one failed deal "
                   'under the Buyer rules.')


def button(role, key, label, path=None):
    href = '{{marketplace.url}}%s' % (path or ('/%s/{{url-encode id}}/' % role))
    return '''                <table style="padding:16px 0 0" align="center" border="0" cellPadding="0" cellSpacing="0" role="presentation" width="100%%">
                  <tbody>
                    <tr>
                      <td><a href="%(href)s" target="_blank" style="color:#FFF;background-color:%(brand)s;border-radius:4px;font-size:15px;text-decoration:none;text-align:center;display:inline-block;min-width:210px;padding:16px 32px;line-height:120%%;max-width:100%%">%(label)s</a>
                        <div>
                          <p style="font-size:14px;line-height:1.5;margin:16px 0;color:#484848">{{t "TransactionEmails.AccessibleLinkText" "Can't click the button? Here's a link for your convenience:"}} <a target="_blank" style="color:%(brand)s;text-decoration:none" href="%(href)s">%(href)s</a></p>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>''' % {'href': href, 'brand': BRAND, 'label': t(key, label)}


def page(title, body):
    return '''<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en">
  {{set-translations (asset "content/email-texts.json")}}
  {{set-locale (asset "general/localization.json" "locale" "en_US")}}
  {{set-timezone "America/New_York"}}
  <head>
    <meta http-equiv="Content-Type" content="text/html charset=UTF-8" />
  </head>{{#with transaction}}
  <table style="background-color:#FFF;margin:0 auto;padding:24px 12px 0;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif" align="center" border="0" cellPadding="0" cellSpacing="0" role="presentation" width="100%%">
    <tbody>
      <tr>
        <td>
          <table align="center" role="presentation" cellSpacing="0" cellPadding="0" border="0" width="100%%" style="max-width:600px;margin:0 auto">
            <tr style="width:100%%">
              <td>
                <h1 style="color:#484848;font-size:26px;line-height:1.3;font-weight:700">%s</h1>
%s
                {{/with}}
                <div>
                  <hr style="width:100%%;border:none;border-top:1px solid #eaeaea;border-color:#E1E1E1;margin:20px 0" />
                  <p style="font-size:12px;line-height:15px;margin:0 auto;color:#b7b7b7;text-align:left;margin-bottom:50px">{{t "TransactionEmails.MembershipParagraph" "You're a member of {marketplaceName}. If you no longer want to receive these emails, please contact {marketplaceName} team." marketplaceName=marketplace.name }}</p>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </tbody>
  </table>
</html>
''' % (title, '\n'.join(body))


def subject(key, text):
    return ('{{set-translations (asset "content/email-texts.json")}}'
            '{{t "CapeSwapEmails.Offers.%s" "%s" listingTitle=transaction.listing.title}}' % (key, text))


# Build 6B (OFFERS_AUTOPAY): the order's note says when the automatic payment did not go
# through (metadata.capeswapOffer.autopayFailed, written by CapeSwap's server). The key is
# offers.orderKey in src/config/configCapeSwapBuying.js.
AUTOPAY_FAILED = ('                {{#if metadata.capeswapOffer.autopayFailed}}\n'
                  '                <p style="%s;font-weight:700">%s</p>\n'
                  '                {{/if}}'
                  % (P, t('AcceptedToCustomer.AutopayFailed',
                          'We could not charge your saved card, so nothing was paid. '
                          'Pay now to keep the item.')))

SEE_SALE = button('sale', 'SeeOfferCta', 'See the offer')
SEE_ORDER = button('order', 'SeeOfferCta', 'See the offer')
PAY_NOW = button('order', 'PayNowCta', 'Pay now')

EMAILS = {
    # ------------------------------ to the seller ------------------------------
    'purchase-offer-new-to-provider': (
        subject('NewToProvider.Subject', 'You have an offer on {listingTitle}'),
        page(t('NewToProvider.Title', 'You have an offer'), [
            para('NewToProvider.Content', 'A buyer made an offer on {listingTitle}.', **{'listingTitle': 'listing.title'}),
            OFFER_AMOUNT,
            SELLER_EARNS,
            by_deadline('AnswerBy', 'Answer by %s. After that the offer ends.' % DATE),
            para('NewToProvider.Choices', 'You can accept it, make a counter offer or decline it.'),
            SEE_SALE,
        ])),
    'purchase-offer-reminder-to-provider': (
        subject('ReminderToProvider.Subject', '2 hours left to answer the offer on {listingTitle}'),
        page(t('ReminderToProvider.Title', '2 hours left to answer'), [
            para('ReminderToProvider.Content', 'The offer on {listingTitle} is still waiting for your answer.', **{'listingTitle': 'listing.title'}),
            OFFER_AMOUNT,
            by_deadline('EndsAt', 'It ends %s.' % DATE),
            SEE_SALE,
        ])),
    'purchase-offer-withdrawn-to-provider': (
        subject('WithdrawnToProvider.Subject', 'The offer on {listingTitle} was withdrawn'),
        page(t('WithdrawnToProvider.Title', 'The buyer withdrew the offer'), [
            para('WithdrawnToProvider.Content', 'The buyer took back the offer on {listingTitle}. Your listing is not changed.', **{'listingTitle': 'listing.title'}),
            SEE_SALE,
        ])),
    'purchase-offer-expired-to-provider': (
        subject('ExpiredToProvider.Subject', 'The offer on {listingTitle} ended'),
        page(t('ExpiredToProvider.Title', 'The offer ended'), [
            para('ExpiredToProvider.Content', 'The offer on {listingTitle} got no answer in 24 hours, so it ended. Your listing is not changed.', **{'listingTitle': 'listing.title'}),
            SEE_SALE,
        ])),
    'purchase-offer-accepted-to-provider': (
        subject('AcceptedToProvider.Subject', 'Offer accepted on {listingTitle}'),
        page(t('AcceptedToProvider.Title', 'The offer is accepted'), [
            para('AcceptedToProvider.Content', 'The offer on {listingTitle} is accepted. The item is on hold for this buyer.', **{'listingTitle': 'listing.title'}),
            ACCEPTED_AMOUNT,
            SELLER_EARNS,
            by_deadline('AcceptedToProvider.PayBy', 'The buyer has until %s to pay.' % DATE),
            para('AcceptedToProvider.Next', "You'll get an email when the buyer pays. If the buyer doesn't pay in time, your listing opens again by itself."),
            SEE_SALE,
        ])),
    'purchase-offer-declined-to-provider': (
        subject('DeclinedToProvider.Subject', 'The buyer declined your counter offer on {listingTitle}'),
        page(t('DeclinedToProvider.Title', 'The buyer declined your counter offer'), [
            para('DeclinedToProvider.Content', 'The buyer declined your counter offer on {listingTitle}. Your listing is not changed.', **{'listingTitle': 'listing.title'}),
            SEE_SALE,
        ])),
    'purchase-offer-hold-expired-to-provider': (
        subject('HoldExpiredToProvider.Subject', 'The buyer did not pay for {listingTitle}'),
        page(t('HoldExpiredToProvider.Title', 'The buyer did not pay'), [
            para('HoldExpiredToProvider.Content', 'The buyer did not pay for the accepted offer on {listingTitle} in 24 hours. The hold ended and your listing is open again.', **{'listingTitle': 'listing.title'}),
            para('HoldExpiredToProvider.Next', "You don't need to do anything."),
            SEE_SALE,
        ])),
    'purchase-offer-closed-to-provider': (
        subject('ClosedToProvider.Subject', 'The hold on {listingTitle} ended'),
        page(t('ClosedToProvider.Title', 'The hold ended'), [
            para('ClosedToProvider.Content', '{marketplaceName} support ended the hold on {listingTitle}.', **{'listingTitle': 'listing.title', 'marketplaceName': 'marketplace.name'}),
            para('ClosedToProvider.Support', 'If you have any questions, please contact {marketplaceName} support.', **{'marketplaceName': 'marketplace.name'}),
            SEE_SALE,
        ])),
    # ------------------------------ to the buyer -------------------------------
    'purchase-offer-accepted-to-customer': (
        subject('AcceptedToCustomer.Subject', 'Offer accepted: pay for {listingTitle}'),
        page(t('AcceptedToCustomer.Title', 'The offer is accepted'), [
            para('AcceptedToCustomer.Content', 'The offer on {listingTitle} is accepted. The item is on hold for you.', **{'listingTitle': 'listing.title'}),
            AUTOPAY_FAILED,
            ACCEPTED_AMOUNT,
            BUYER_TOTAL,
            by_deadline('AcceptedToCustomer.PayBy', 'Pay by %s.' % DATE),
            FAILED_DEAL,
            PAY_NOW,
        ])),
    # Build 6B: the buyer chose "Pay automatically if the seller accepts" and the card was charged
    'purchase-offer-autopaid-to-customer': (
        subject('AutopaidToCustomer.Subject', 'Offer accepted and paid: {listingTitle}'),
        page(t('AutopaidToCustomer.Title', 'Your offer is accepted and paid'), [
            para('AutopaidToCustomer.Content', 'The seller accepted your offer on {listingTitle}.', **{'listingTitle': 'listing.title'}),
            ACCEPTED_AMOUNT,
            para('AutopaidToCustomer.Charged', 'We charged your saved card %s.' % MONEY, bold=True,
                 amount='payin-total.amount', currency='payin-total.currency'),
            para('AutopaidToCustomer.Why', 'You chose to pay automatically when you made the offer. The order ships to the address saved in your account.'),
            para('AutopaidToCustomer.Next', "You'll get a receipt soon. You don't need to do anything."),
            button('order', 'SeeOrderCta', 'See your order'),
        ])),
    'purchase-offer-hold-reminder-to-customer': (
        subject('HoldReminderToCustomer.Subject', '2 hours left to pay for {listingTitle}'),
        page(t('HoldReminderToCustomer.Title', '2 hours left to pay'), [
            para('HoldReminderToCustomer.Content', 'Your accepted offer on {listingTitle} is still on hold for you.', **{'listingTitle': 'listing.title'}),
            ACCEPTED_AMOUNT,
            BUYER_TOTAL,
            by_deadline('HoldReminderToCustomer.PayBy', 'The hold ends %s.' % DATE),
            FAILED_DEAL,
            PAY_NOW,
        ])),
    'purchase-offer-declined-to-customer': (
        subject('DeclinedToCustomer.Subject', 'Your offer on {listingTitle} was declined'),
        page(t('DeclinedToCustomer.Title', 'Your offer was declined'), [
            para('DeclinedToCustomer.Content', 'The seller declined your offer on {listingTitle}. Nothing was charged.', **{'listingTitle': 'listing.title'}),
            para('DeclinedToCustomer.Next', 'You can still buy it at the listed price while it is for sale.'),
            SEE_ORDER,
        ])),
    'purchase-offer-counter-to-customer': (
        subject('CounterToCustomer.Subject', 'The seller made a counter offer on {listingTitle}'),
        page(t('CounterToCustomer.Title', 'The seller made a counter offer'), [
            para('CounterToCustomer.Content', 'The seller answered your offer on {listingTitle} with a counter offer.', **{'listingTitle': 'listing.title'}),
            COUNTER_AMOUNT,
            BUYER_TOTAL,
            by_deadline('AnswerBy', 'Answer by %s. After that the offer ends.' % DATE),
            para('CounterToCustomer.Choices', 'Open the offer to answer it.'),
            SEE_ORDER,
        ])),
    'purchase-offer-reminder-to-customer': (
        subject('ReminderToCustomer.Subject', '2 hours left to answer the counter offer on {listingTitle}'),
        page(t('ReminderToCustomer.Title', '2 hours left to answer'), [
            para('ReminderToCustomer.Content', "The seller's counter offer on {listingTitle} is still waiting for your answer.", **{'listingTitle': 'listing.title'}),
            COUNTER_AMOUNT,
            by_deadline('EndsAt', 'It ends %s.' % DATE),
            SEE_ORDER,
        ])),
    'purchase-offer-expired-to-customer': (
        subject('ExpiredToCustomer.Subject', 'The offer on {listingTitle} ended'),
        page(t('ExpiredToCustomer.Title', 'The offer ended'), [
            para('ExpiredToCustomer.Content', 'The offer on {listingTitle} got no answer in 24 hours, so it ended. Nothing was charged.', **{'listingTitle': 'listing.title'}),
            SEE_ORDER,
        ])),
    'purchase-offer-hold-expired-to-customer': (
        subject('HoldExpiredToCustomer.Subject', 'The hold on {listingTitle} ended'),
        page(t('HoldExpiredToCustomer.Title', 'The hold ended'), [
            para('HoldExpiredToCustomer.Content', 'Your accepted offer on {listingTitle} was not paid in 24 hours, so the hold ended. Nothing was charged.', **{'listingTitle': 'listing.title'}),
            para('HoldExpiredToCustomer.FailedDeal', 'This counts as one failed deal under the Buyer rules.'),
            SEE_ORDER,
        ])),
    'purchase-offer-closed-to-customer': (
        subject('ClosedToCustomer.Subject', 'Your offer on {listingTitle} has ended'),
        page(t('ClosedToCustomer.Title', 'Your offer has ended'), [
            para('ClosedToCustomer.Content', '{listingTitle} is no longer available, so your offer has ended. Nothing was charged.', **{'listingTitle': 'listing.title'}),
            para('ClosedToCustomer.Thanks', 'Thank you for making an offer. We hope you find another one you love.'),
            button('order', 'ShopCta', 'Shop CapeSwap', path='/s'),
        ])),
}

BANNED = ('authentic', 'verified', 'official', 'licensed', 'guaranteed real')
for name, (subject_text, html) in EMAILS.items():
    folder = os.path.join(OUT, name)
    os.makedirs(folder, exist_ok=True)
    for text in (subject_text, html):
        low = text.lower()
        assert not any(word in low for word in BANNED), name
    assert html.count('{{#with transaction}}') == 1 and html.count('{{/with}}') == 1, name
    assert html.count('{{#if') == html.count('{{/if}}'), name
    assert html.count('{{#each') == html.count('{{/each}}'), name
    with open(os.path.join(folder, '%s-html.html' % name), 'w') as f:
        f.write(html)
    with open(os.path.join(folder, '%s-subject.txt' % name), 'w') as f:
        f.write(subject_text)
print('emails written: %d' % len(EMAILS))
