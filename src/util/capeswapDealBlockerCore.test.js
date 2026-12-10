import { findOffsite } from './capeswapDealBlockerCore';

const ALLOWED = ['capeswap.com', 'usps.com', 'ups.com', 'fedex.com'];
const check = text => findOffsite(text, { allowedLinkHosts: ALLOWED });
const kindsOf = text => check(text).kinds;

describe('Off-site deal blocker: what it stops', () => {
  it.each([
    ['Zelle me and I will ship today', 'payment'],
    ['tracking 555-123-4567', 'phone'],
    ['no tracking yet, just call 5551234567 ok', 'phone'],
    ['can you do venmo?', 'payment'],
    ['Cash App works for me', 'payment'],
    ['cashapp is easier', 'payment'],
    ['PayPal friends and family please', 'payment'],
    ['send it F&F', 'payment'],
    ['f and f only', 'payment'],
    ['friends & family saves us both', 'payment'],
    ['I take z e l l e', 'payment'],
    ['pay by z e l l e a s a p', 'payment'],
    ['v.e.n.m.o is fine', 'payment'],
    ['ze11e works', 'payment'],
    ['venm0 me', 'payment'],
    ['c@sh app?', 'payment'],
    ['ca$happ', 'payment'],
    ['zèlle', 'payment'],
    ['zellle or venmooo', 'payment'],
    ['pay pal me', 'payment'],
    ['ven mo', 'payment'],
    ['pay with gift cards', 'payment'],
    ['wire transfer is ok', 'payment'],
    ['bitcoin accepted', 'payment'],
    ['we could pay outside and save', 'outside'],
    ['I can pay you directly', 'outside'],
    ['paying in cash is fine', 'outside'],
    ['let us finish this outside of CapeSwap', 'outside'],
    ['take it off the site', 'outside'],
    ['off-platform is cheaper', 'outside'],
    ['we can skip the fees', 'outside'],
    ['text me', 'outside'],
    ['call me tonight', 'outside'],
    ['my number is in my profile', 'outside'],
    ['my email: ask me', 'outside'],
  ])('%s', (text, kind) => {
    expect(kindsOf(text)).toContain(kind);
    expect(check(text).blocked).toBe(true);
  });

  it.each([
    ['555-123-4567'],
    ['(555) 123-4567'],
    ['555.123.4567'],
    ['555 123 4567'],
    ['5551234567'],
    ['1-555-123-4567'],
    ['+1 555 123 4567'],
    ['+44 7911 123456'],
    ['5 5 5 1 2 3 4 5 6 7'],
    ['five five five one two three four five six seven'],
    ['555 one two three 4567'],
    ['five five five, 123, 4567'],
    ['double five five one two three four five six seven'],
    ['it is 555-123-4567 thanks'],
  ])('phone: %s', text => {
    expect(kindsOf(text)).toContain('phone');
  });

  it.each([
    ['sam@example.com'],
    ['Sam.Lee+toys@Example.co.uk'],
    ['sam (at) example.com'],
    ['sam [at] example dot com'],
    ['sam at example dot com'],
    ['sam at example.com'],
    ['reach me on gmail, samlee99'],
  ])('email: %s', text => {
    expect(kindsOf(text)).toContain('email');
  });

  it.each([
    ['@samcollects on the gram'],
    ['find me on Instagram'],
    ['my insta is samcollects'],
    ['ig: samcollects'],
    ['my IG is samcollects'],
    ['add me on WhatsApp'],
    ['telegram is better'],
    ['Discord: sam#1234'],
    ['w h a t s a p p'],
    ['1nstagram'],
    ['snapchat?'],
    ['fb messenger'],
  ])('handle: %s', text => {
    expect(kindsOf(text)).toContain('handle');
  });

  it.each([
    ['https://example.com/pay'],
    ['http://mystore.shop'],
    ['www.mystore.shop'],
    ['see mystore.com'],
    ['ebay.com/itm/123'],
    ['bit.ly/abc'],
    ['paypal.me/sam'],
    ['wa.me/15551234567'],
    ['mystore dot com'],
    ['mystore (dot) com'],
    ['not-capeswap.com'],
    ['capeswap.com.evil.net/login'],
  ])('link: %s', text => {
    expect(kindsOf(text)).toContain('link');
  });
});

describe('Off-site deal blocker: what it lets through', () => {
  it.each([
    [''],
    ['   '],
    ['Thanks! I will ship it tomorrow morning.'],
    ['Is the box mint? Any shelf wear?'],
    ['Here is the listing: https://www.capeswap.com/l/doom-figure/abc'],
    ['capeswap.com/l/abc is the other one'],
    ['Tracking: https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000'],
    ['USPS 9400 1000 0000 0000 0000 00'],
    ['FedEx 7712 3456 7890'],
    ['UPS 1Z999AA10123456784'],
    ['Tracking number: 1234567890 (DHL)'],
    ["Here's the DHL tracking number for your order: 1234567890"],
    ['tracking # is 1234567890'],
    ['It is $1,200.00 firm, shipped 12/09/2026'],
    ['I have issues 1 2 3 4 5 6 7 8 9 10'],
    ['I have one 1990 figure and two 1992 figures'],
    ['Issue 300-310 run, 9.8 CGC'],
    ['ZIP 12345-6789'],
    ['This is my number one grail!'],
    ['2 @ $40 each works'],
    ['@40 each'],
    ['Zootopia Gazelle figure, new in box'],
    ['The Bat-Signal lights up'],
    ['Loungefly messenger bag'],
    ['Thanks.Shop looks great'],
    ['Sounds good.Info on shipping soon'],
    ['I will be at home. Come by the listing again'],
    ['I guess so, ig'],
    ['Paid! The payment went through, shipping directly to your address'],
    ['Can you take a photo of the back? A snap is fine'],
    ['S.H.I.E.L.D. agents set'],
    ['Size S, M, L or XL?'],
    ['I paid for it already'],
    ['Did the fee change?'],
    ['My phone died, sorry for the late reply'],
    ['The Guarantee covers it, right?'],
  ])('%s', text => {
    expect(check(text)).toEqual({ blocked: false, kinds: [] });
  });

  it('stops every link when no site is allowed', () => {
    expect(findOffsite('https://www.capeswap.com/l/abc').kinds).toEqual(['link']);
  });

  it('names every sign in one message', () => {
    expect(kindsOf('venmo @sam or 555-123-4567, sam@example.com')).toEqual([
      'phone',
      'email',
      'handle',
      'payment',
    ]);
  });
});
