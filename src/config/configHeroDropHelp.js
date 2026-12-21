// HeroDrop: the questions and answers of the Customer Service page (/customer-service).
//
// HOW TO EDIT
// - Change a question or an answer: edit its words between the quotes, save the file.
//   On your own computer the page updates by itself. The online site needs a new deploy.
// - An answer is a list of lines. Each line in quotes is a paragraph. A line written as a list
//   of lines in square brackets ([ ... ]) shows as bullet points.
// - A link inside an answer is written [the words](where). "where" is one of:
//     #reset-password   another question on this page (its "id")
//     email             an email to HeroDrop's support address (set in configHeroDrop.js)
//     fees, orders ...  one of the pages listed under "links" at the bottom of this file
//   A link that cannot be made shows its words as plain text, so it never points at nothing.
// - "id" is the question's own address: /customer-service#reset-password opens that question.
//   Use small letters and dashes, and do not use the same id twice.
// - Each topic should keep 3 to 5 questions.
// - "check" is a note for the owner only, never shown on the page: an answer that should be
//   checked before the page goes online. Delete the line once the answer is right.
// - The topic names, the headings and the buttons are not here: they are text keys starting
//   with "HeroDrop.customerService." in src/translations/en.json (or Console > Content >
//   Marketplace texts).
// - "switchQuestions" (under the topics) are questions about a part of the site that has its
//   own on/off switch. Such a question shows only while its switch is on, at the end of its
//   topic. They do not count toward a topic's 3 to 5 questions.
//
// WHERE THE ANSWERS COME FROM
// - Fees, shipping, returns and refunds: only what the Fees, Shipping rules and Returns and
//   refunds pages say (herodrop-kit/policy-pages/). Change those pages and these answers together.
// - Buying, selling and account: how the site works today, read from the site's code and the
//   button words set in Console.

// The fee and membership numbers in the answers come from configMoney.js, so the answers
// always say what is really charged. The example sums are worked out from those numbers too.
const money = require('./configMoney');
// The claim numbers ("within 3 days of delivery") come from configCapeSwapGuarantee.js
const guarantee = require('./configCapeSwapGuarantee');
// When an order is complete: the same sentence everywhere (configOrderCompletes.js)
const { ORDER_COMPLETES, ORDER_COMPLETES_AFTER_DELIVERY } = require('./configOrderCompletes');
// The Price Check numbers ("3 or more sales", "within 10%") come from configCapeSwapBuying.js,
// and so do the numbers of the saved addresses, offers and alerts answers
const { priceCheck, addressBook, offers, alerts, klarna } = require('./configCapeSwapBuying');

const sellerFee = money.sellerFeePercent;
// An amount in dollars as the answers write it: $105, $10.50
// A number of days as the answers write it: 1 day, 3 days
const days = n => (n === 1 ? '1 day' : `${n} days`);
const usd = cents => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
// The Klarna answer's two amounts: $50 and $10,000
const KLARNA_LOW = usd(klarna.minTotalInCents);
const KLARNA_HIGH = `$${Math.round(klarna.maxTotalInCents / 100).toLocaleString('en-US')}`;
// The seller fee on an item price, rounded to the nearest cent (the server rounds the same way)
const feeOn = cents => Math.round((cents * sellerFee) / 100);
// The example the answers use: a $105 item with $8 shipping
const EXAMPLE_ITEM = 10500;
const EXAMPLE_SHIPPING = 800;
// Price Check looks back this many months
const PRICE_CHECK_MONTHS = Math.round(priceCheck.windowDays / 30.4);

// "How do I get paid?": when the payout is sent. While launch basics Build 5 is on, the line in
// afterDeliveryLines (below) shows in its place.
const GET_PAID_LINE = `CapeSwap holds the buyer's payment until the order is complete. ${ORDER_COMPLETES} The payout is then sent to your bank account: the item price minus CapeSwap's ${sellerFee}% fee, plus the shipping you charged.`;
// The shipping button asks for the carrier and tracking number while Build 5 is on
const SHIP_STEP_LINE = 'Click "I\'ve shipped this order" on the sale page.';
const SHIP_STEP_LINE_AFTER_DELIVERY =
  'Click "I\'ve shipped this order" on the sale page and add the carrier and tracking number.';
const GET_PAID_LINE_AFTER_DELIVERY = `CapeSwap holds the buyer's payment until the order is complete. ${ORDER_COMPLETES_AFTER_DELIVERY} The payout is then sent to your bank account: the item price minus CapeSwap's ${sellerFee}% fee, plus the shipping you charged.`;

// Sealed item protection (SEALED_PROTECTION): while it is on, these lines show in place of the
// ones they follow, like afterDeliveryLines. The lawyer reviews them before launch.
const sealed = require('./configSealedProtection');
const FINAL_SALE_LINE = 'Every other sale is final, unless the seller accepts returns.';
const REPORT_PHOTOS_LINE =
  'Then [email us](email) the photos: the item, the box and the shipping label. For a fake, add what shows it is fake. For an item that is not as described, add photos of it next to the listing photos.';
const SEND_BACK_LINE = `You send the item back within ${days(
  guarantee.sendBackDays
)} of the decision, with tracking, in the condition it arrived. When the seller pays the return shipping, they send you a prepaid return label. Nothing is sent back when an item never arrived.`;
const REFUND_LINE =
  'When tracking shows the return is on its way, CapeSwap cancels the order and your refund is sent.';

const configHeroDropHelp = {
  sealedLines: {
    [FINAL_SALE_LINE]: `${FINAL_SALE_LINE} Claims need proof. Sealed items need an unboxing video. Swapped returns are denied.`,
    [REPORT_PHOTOS_LINE]: `${REPORT_PHOTOS_LINE} For a factory sealed item, add the link to your unboxing video in the claim form. It must be one unbroken video that starts with the shipping box still closed. Without it, a claim for missing parts, damage, a wrong item, a fake or an item not as described is denied.`,
    [SEND_BACK_LINE]: `If CapeSwap approves a return, the seller sends you a prepaid return label within ${days(
      sealed.days.returnLabel
    )}. Send the item back within ${days(
      sealed.days.returnShip
    )}, with tracking, in the condition it arrived. If you don't, the claim closes and the seller is paid. Nothing is sent back when an item never arrived.`,
    [REFUND_LINE]: `When the return arrives, the seller has ${days(
      sealed.days.returnCheck
    )} to check it. If it matches what they sent, or they don't answer, your refund is sent. A swapped or damaged return is denied, and the buyer's account is banned.`,
  },
  // Anti-swap round 2 (ANTI_SWAP_PLUS): on top of sealedLines while it is on.
  // TODO: Brandon + lawyer review before prod.
  antiSwapLines: {
    [FINAL_SALE_LINE]: `${FINAL_SALE_LINE} Claims need proof. Sealed items and orders of $150 or more need an unboxing video. Swapped returns are denied.`,
    [REPORT_PHOTOS_LINE]: `${REPORT_PHOTOS_LINE} For a factory sealed item, or any order of $150 or more, add the link to your unboxing video in the claim form. It must be one unbroken video that starts with the shipping box still closed. Without it, a claim for missing parts, damage, a wrong item, a fake or an item not as described is denied. Send your photos as they came from your camera: an edited or AI-changed photo means the claim is denied and your account is suspended.`,
  },
  // Launch basics, Build 5 (payout after delivery): while it is on, these lines show in place
  // of the ones they follow (the Customer Service page, its search and Ask CapeSwap)
  afterDeliveryLines: {
    [GET_PAID_LINE]: GET_PAID_LINE_AFTER_DELIVERY,
    [SHIP_STEP_LINE]: SHIP_STEP_LINE_AFTER_DELIVERY,
  },
  // The six topics, in the order they show. The id names the topic's icon, color and name.
  topics: [
    {
      id: 'buying',
      questions: [
        {
          id: 'how-to-buy',
          question: 'How do I buy an item?',
          answer: [
            'Open the item and click Buy now. If you are not signed in yet, we ask you to sign in or create a free account first.',
            'On the next page you add your shipping address and your card, and you see the full price: the item price and shipping. There are no buyer fees. Click "Confirm and pay" to place the order. Your card details are handled by Stripe.',
            'After you pay, you see your order page. You can find it again any time under [Messages](orders).',
          ],
        },
        {
          id: 'cart',
          question: 'What does "Add to cart" do?',
          answer: [
            'It keeps an item in your [cart](cart) so you can come back to it. Items in the cart are paid for one at a time with their own "Buy now" button, and they are not reserved until you buy them.',
          ],
        },
        {
          id: 'find-orders',
          question: 'Where can I see my orders?',
          answer: [
            'Click Messages at the top of the page, then "Purchases". Each order has its own page with its status and a chat with the seller. [See your orders](orders).',
          ],
        },
        {
          id: 'message-seller',
          question: 'Can I message the seller before I buy?',
          answer: [
            'No. The chat with the seller opens after you buy, on your order page. Keep every deal and payment on CapeSwap: the [CapeSwap Guarantee](returns) does not cover items paid for outside CapeSwap.',
          ],
        },
        {
          id: 'after-paying',
          question: 'What happens after I pay?',
          answer: [
            'The seller ships within 3 business days and sends you the tracking number in the order chat. When the item arrives, check it, then click "I\'ve received my order" on your order page.',
            'If something is wrong, report it before you click that button. See [How do I report a fake or damaged item?](#report-problem)',
            'After you mark the order received, you and the seller can each leave a review on the order page.',
          ],
        },
      ],
    },
    {
      id: 'selling',
      questions: [
        {
          id: 'how-to-sell',
          question: 'How do I list an item?',
          answer: [
            'Click [Sell](sell) at the top of the page. You go through four steps and click Next after each:',
            [
              'Details: the title, the description and the item details, such as its universe and category.',
              'Pricing & stock: the price.',
              'Delivery: your shipping price.',
              'Photos: at least one photo of the item.',
            ],
            'Then click "Publish listing". Listing an item is free. See [How do CapeSwap fees work?](#how-fees-work)',
          ],
        },
        {
          id: 'get-paid',
          question: 'How do I get paid?',
          answer: [
            'Payments are handled by Stripe. Before your first listing goes live, add your [payout details](payouts): choose your account type and country, click "Save details", then finish on Stripe\'s own page, where you verify your identity and add your bank account.',
            GET_PAID_LINE,
          ],
        },
        {
          id: 'item-sold',
          question: 'What do I do when my item sells?',
          answer: [
            'You get an email, and the sale shows under Messages, "Sales". [See your sales](sales).',
            [
              'Pack the item by the packing rules and ship it within 3 business days of the order being paid.',
              'Send the tracking number in the order chat the day it ships. An order with no tracking number counts as not shipped.',
              SHIP_STEP_LINE,
            ],
            'An item over $500 ships with signature confirmation and insurance for the full price. See the [Shipping rules](shipping).',
          ],
        },
        {
          id: 'edit-listing',
          question: 'How do I edit or close a listing?',
          answer: [
            'Open your profile menu at the top of the page and choose [Your listings](listings). Each listing has "Edit listing", and its menu has "Close listing". A closed listing is hidden from the shop until you click "Open listing".',
          ],
        },
        {
          id: 'tax-form',
          question: 'Will I get a tax form for my sales?',
          answer: [
            'If you sell more than $20,000 and more than 200 items in a year, Stripe sends you a 1099-K tax form.',
            'You can download a list of your completed sales for any year from your [sales](sales): the date, the item, the sale price, the shipping, the CapeSwap fee and the amount paid out to you.',
          ],
          check:
            'Fix #35: the 1099-K sentence is the wording you gave. Some states send the form from lower amounts, and Stripe sends it only once 1099 tax forms are set up for connected accounts in the Stripe Dashboard. Ask your accountant whether to add a line about state rules.',
        },
      ],
    },
    {
      id: 'account',
      questions: [
        {
          id: 'create-account',
          question: 'How do I create a CapeSwap account?',
          answer: [
            'Click [Create account](signup) at the top of the page (on a phone, open the menu). Fill in your email, your name and a password of at least 8 characters, accept the Terms of Service and the Privacy Policy, and click "Create account". An account is free.',
            'You can also create it when you buy: click Buy now on an item and we ask for your details before payment.',
            'We then email you a link to confirm your email address. See [How do I confirm my email address?](#confirm-email)',
          ],
        },
        {
          id: 'reset-password',
          question: 'I forgot my password. How do I reset it?',
          answer: [
            'Go to the [Sign in](login) page and click "Reset password", or open the [password reset page](recoverPassword) directly. Enter the email of your account and click "Send instructions".',
            'Open the email we send you, click the link and choose a new password. If the email does not come, check your spam folder.',
          ],
        },
        {
          id: 'confirm-email',
          question: 'How do I confirm my email address?',
          answer: [
            'After you create your account we email you a link. Click it to confirm your address. Until you do, we cannot email you about your orders, and those emails are not sent later.',
            'No email? Check your spam folder, or go to [Contact details](contactDetails) and click "Resend verification email". You can fix a typo in your address there too.',
          ],
        },
        {
          id: 'change-details',
          question: 'How do I change my email, password or profile?',
          answer: [
            'Open your profile menu at the top of the page.',
            [
              '[Profile settings](profileSettings): your name, display name, profile picture and bio.',
              'Account settings: your email ([Contact details](contactDetails)), your [Password](password), your [Payout details](payouts) and your saved [Payment methods](paymentMethods).',
            ],
            'To change your email, you also type your current password.',
          ],
        },
        {
          id: 'delete-account',
          question: 'How do I delete my account?',
          answer: [
            'Go to Account settings, then [Manage account](manageAccount), and follow the steps under "Delete your account". You type your current password to confirm.',
            'An account cannot be deleted while it still has an open order. Finish those first, or [email us](email).',
          ],
        },
      ],
    },
    {
      id: 'returns',
      rules: 'returns',
      questions: [
        {
          id: 'guarantee',
          question: 'What does the CapeSwap Guarantee cover?',
          answer: [
            'You get a full refund if:',
            [
              'the item never arrived,',
              'the item is fake or a bootleg,',
              'the item is not what the listing said (wrong item, damage that was not shown, or missing parts), or',
              'the item arrived broken.',
            ],
            FINAL_SALE_LINE,
          ],
        },
        {
          id: 'report-problem',
          question: 'How do I report a fake or damaged item?',
          answer: [
            `Report it within ${days(
              guarantee.reportDays
            )} of delivery, and always before you mark the order received. On your order page, click "Dispute order", explain what is wrong and send it.`,
            REPORT_PHOTOS_LINE,
            'See [How does a claim work?](#claim-steps)',
          ],
        },
        {
          id: 'claim-steps',
          question: 'How does a claim work?',
          answer: [
            [
              `You report it within ${days(
                guarantee.reportDays
              )} of delivery, with photos of the item, the box and the shipping label. When an item never arrived, you send the tracking instead of photos.`,
              `The seller has ${days(
                guarantee.sellerAnswerDays
              )} to answer with their side and their photos.`,
              `CapeSwap decides within ${days(
                guarantee.decideDays
              )} by comparing the photos with the listing.`,
              SEND_BACK_LINE,
              REFUND_LINE,
            ],
            'If CapeSwap decides for the seller, the order is marked received and the seller is paid.',
          ],
        },
        {
          id: 'change-of-mind',
          question: 'Can I return an item if I change my mind?',
          answer: [
            'Not under the Guarantee: if nothing is wrong with the item, the sale is final.',
            'Some sellers accept returns and say so on the listing. Ask the seller before you mark the order received. You pay the return shipping and send the item back in the same condition, and CapeSwap then cancels the order and refunds you.',
            'CapeSwap does not do exchanges, because every item is one of a kind.',
          ],
        },
        {
          id: 'refund-amount',
          question: 'What does a full refund include?',
          answer: [
            'Everything you paid: the item price and the shipping. CapeSwap refunds an order in full or not at all: there are no partial refunds.',
          ],
        },
      ],
    },
    {
      id: 'shipping',
      rules: 'shipping',
      questions: [
        {
          id: 'how-shipping-works',
          question: 'How does shipping work?',
          answer: [
            'Sellers ship every order. The shipping price is shown on every listing, and you pay it at checkout with the item.',
            'The seller ships within 3 business days of the order being paid, with tracking on every package. Any order with an item price over $500 ships with signature confirmation and insurance for the full price.',
          ],
        },
        {
          id: 'track-order',
          question: 'How do I track my order?',
          answer: [
            'The seller sends the tracking number in the order chat on the day it ships. Open your order under [Messages](orders) to find it.',
            'When your item arrives, check it, then mark the order received.',
          ],
        },
        {
          id: 'item-not-arrived',
          question: 'My item has not arrived. What can I do?',
          answer: [
            'If your order has not shipped after 3 business days, you can [ask CapeSwap](email) to cancel it for a full refund.',
            'If tracking shows no delivery 10 days after it shipped, report it from your order page: click "Dispute order" and explain what happened. Do this before the order completes, 14 days after the seller marks it shipped. You get a full refund under the [CapeSwap Guarantee](returns).',
          ],
        },
        {
          id: 'international',
          question: 'Do sellers ship outside the United States?',
          answer: [
            'No. CapeSwap ships within the United States only. You need a US shipping address to buy.',
          ],
        },
        {
          id: 'packing',
          question: 'How should I pack an item I sold?',
          answer: [
            [
              'Comics: in a bag and board, between two pieces of cardboard.',
              'Graded slabs: in bubble wrap, inside a box.',
              'Statues: double boxed.',
            ],
            "You are responsible for the item until the carrier delivers it to the buyer's address.",
          ],
        },
      ],
    },
    {
      id: 'fees',
      rules: 'fees',
      questions: [
        {
          id: 'how-fees-work',
          question: 'How do CapeSwap fees work?',
          answer: [
            'Buyers: no buyer fees. The price you see is the price you pay, plus shipping.',
            `Sellers: listing is free. CapeSwap keeps ${sellerFee}% of the item price when it sells. That's it.`,
          ],
        },
        {
          id: 'buyer-fees',
          question: 'What do I pay as a buyer?',
          answer: [
            'No buyer fees. The price you see is the price you pay, plus shipping. Nothing is added at checkout, and every order is covered by the [CapeSwap Guarantee](returns).',
            `For example, a ${usd(EXAMPLE_ITEM)} item with ${usd(
              EXAMPLE_SHIPPING
            )} shipping costs ${usd(EXAMPLE_ITEM + EXAMPLE_SHIPPING)} in all.`,
            'An order gets one discount at most: when two could apply, you get the one that saves more. Shipping is never discounted.',
          ],
        },
        {
          id: 'seller-fees',
          question: 'What do I pay as a seller?',
          answer: [
            `Listing is free. CapeSwap keeps ${sellerFee}% of the item price when it sells. That's it. There is no monthly fee and no fee on the shipping you charge. The fee comes out of your payout automatically.`,
            `For example, on a ${usd(EXAMPLE_ITEM)} item with ${usd(
              EXAMPLE_SHIPPING
            )} shipping, you receive ${usd(
              EXAMPLE_ITEM - feeOn(EXAMPLE_ITEM) + EXAMPLE_SHIPPING
            )}: ${usd(EXAMPLE_ITEM)} − ${usd(feeOn(EXAMPLE_ITEM))} fee + ${usd(
              EXAMPLE_SHIPPING
            )} shipping.`,
            'Discounts never come out of your money. When a buyer gets money off, CapeSwap pays for it and you get the same as on any other sale.',
            'When you get paid: see [How do I get paid?](#get-paid)',
          ],
        },
        {
          id: 'how-to-pay',
          question: 'How do I pay for an order?',
          answer: [
            'With a card, on the checkout page. Your card details are handled by Stripe. You can tick "Save card details for future orders" to use the card again next time, and remove it later under [Payment methods](paymentMethods).',
          ],
        },
        {
          id: 'fee-refund',
          question: 'What happens to the fee if an order is refunded?',
          answer: [
            'On a full refund the buyer gets back everything they paid, and the seller pays no fee.',
          ],
        },
      ],
    },
  ],

  // Questions that show only while a buying switch is on (src/config/configCapeSwapBuying.js).
  // "topic" is the topic the question joins, at its end; "buying" is the switch's id.
  switchQuestions: [
    {
      // CapeSwap Price Check (Build 5): the server setting PRICE_CHECK
      topic: 'buying',
      buying: 'buyerPriceCheck',
      question: {
        id: 'price-check',
        question: 'How does Price Check work?',
        answer: [
          'Price Check is on every item page, by the price. It compares the price with what the same item sold for on CapeSwap.',
          `It only counts completed CapeSwap sales from the last ${PRICE_CHECK_MONTHS} months. Cancelled and refunded orders are left out. The prices are item prices, without shipping.`,
          'Two items count as the same only when the details the seller filled in match: the category and the item or set number, for comics also the series, issue and variant, and for trading cards the set and card number. Titles are never used to match.',
          'A graded item is only compared with items graded by the same company at the same grade. An ungraded item is only compared with ungraded items. Ungraded items in different conditions are compared together, so each sale shows its condition.',
          `With ${priceCheck.minSales} or more sales you see one of three labels:`,
          [
            `"Below recent sales": more than ${priceCheck.inLinePercent}% under the middle price.`,
            `"In line with recent sales": within ${priceCheck.inLinePercent}% of the middle price.`,
            `"Above recent sales": more than ${priceCheck.inLinePercent}% over the middle price.`,
          ],
          'The middle price is the median: half of the sales were lower and half were higher. You also see the lowest and the highest sale, the number of sales and the months they cover.',
          `With fewer than ${priceCheck.minSales} sales it says "Not enough CapeSwap sales yet to compare". CapeSwap never fills the gap with a guess.`,
          'Under the buttons, "Price Check details" shows the last sales, other listings of the same item for sale now, the retail price when the seller added one, and this listing\'s own price changes.',
          'To browse past sales, turn on "Sold" on the [search page](search). Sold items are not for sale.',
          'Price Check is based on CapeSwap sales only. It is not an appraisal, and a past price does not tell you what an item will sell for.',
        ],
      },
    },
    {
      // The faster checkout (Build 1): the server setting CHECKOUT_FAST
      topic: 'buying',
      buying: 'checkoutFast',
      question: {
        id: 'saved-addresses',
        question: 'Can I save my shipping address for next time?',
        check:
          'New on Dec 17, 2026 (Build 8). Read it once against the checkout page before CHECKOUT_FAST goes on at the live site.',
        answer: [
          'Yes. At checkout, tick "Save this address for next time". It is kept private in your account.',
          `You can save up to ${addressBook.max} addresses. At checkout you pick one, make one the default or remove one.`,
          'On your next order your address and your saved card are filled in for you. You see "Review and pay": check them, then press the Pay button, which shows the total.',
          'To save a card, tick "Save card details for future orders" when you pay. You can remove it later under [Payment methods](paymentMethods).',
          'For a US address we may suggest a corrected one. You choose which to use: the suggestion or the one you typed.',
        ],
      },
    },
    {
      // Apple Pay and Google Pay (Build 2): the server setting CHECKOUT_WALLETS
      topic: 'fees',
      buying: 'checkoutWallets',
      question: {
        id: 'apple-google-pay',
        question: 'Can I pay with Apple Pay or Google Pay?',
        check:
          "New on Dec 17, 2026 (Build 8). Google Pay did not show in the owner's Dec 16 test: make sure both buttons show before CHECKOUT_WALLETS goes on at the live site.",
        answer: [
          'Yes, when your phone or browser has Apple Pay or Google Pay set up. The button is at the top of the checkout page, under "Express checkout". If it is not there, this device or browser does not offer it, and you can pay with a card.',
          'Add your shipping address first. Then tap the button and confirm in Apple Pay or Google Pay.',
          'You pay the same total as with a card: the item price and shipping. There are no buyer fees. The payment is handled by Stripe.',
        ],
      },
    },
    {
      // Klarna at checkout: the server setting CHECKOUT_KLARNA
      topic: 'fees',
      buying: 'checkoutKlarna',
      question: {
        id: 'klarna',
        question: 'Can I pay with Klarna?',
        check:
          'New on Dec 17, 2026. Read it once against the checkout page, and against what Klarna shows on its own page, before CHECKOUT_KLARNA goes on at the live site.',
        answer: [
          `Yes, for an order in US dollars that ships to a US address and totals ${KLARNA_LOW} to ${KLARNA_HIGH}. At checkout, choose "Klarna" and press "Continue to Klarna".`,
          "You finish on Klarna's own page. Klarna shows the ways you can pay, such as later or in parts, and decides whether it can offer them to you. Your plan and your payments are with Klarna, under Klarna's terms.",
          'You pay the same total as with a card: the item price and shipping. There are no buyer fees from CapeSwap.',
          `We hold the item for you for ${klarna.waitMinutes} minutes while you finish. If you stop, or Klarna says no, you are not charged, and you can pay with a card instead.`,
          'A Klarna order is an order like any other. It is covered by the [CapeSwap Guarantee](returns), and a refund goes back through Klarna.',
          'Klarna is not offered for local pickup, for an accepted offer, or in Family Mode.',
        ],
      },
    },
    {
      // Offers (Build 6): the server setting OFFERS. The buyer's side.
      topic: 'buying',
      buying: 'offers',
      question: {
        id: 'make-offer',
        question: 'How do I make an offer?',
        check:
          'New on Dec 17, 2026 (Build 8). The failed deal sentence has to match the Buyer rules once the lawyer has approved the offer wording.',
        answer: [
          'When a seller takes offers, the item page has "Make offer" under Buy now. Type the price you want to pay, or tap one of the quick picks. The sheet shows the lowest offer you can send, and the total: your offer plus the listed shipping. There are no buyer fees.',
          'An offer is an amount only. You cannot add a message. Chat opens after you pay.',
          `Your offer lasts ${offers.offerHours} hours. The seller can accept it, decline it or answer with a counter price. You can answer a counter the same way, for ${offers.rounds} rounds at most.`,
          `You can send ${offers.maxPerListing} offers on one item, and have ${offers.maxOpen} open offers at a time.`,
          `If the seller accepts, the item is held for you for ${offers.holdHours} hours. Pay in that time under [Offers](offers). If you don't pay, the hold ends and it counts as one failed deal.`,
          'All your offers are under Messages, on the Offers tab. We also email you when the seller answers.',
        ],
      },
    },
    {
      // Automatic payment (Build 6B): the server setting OFFERS_AUTOPAY
      topic: 'buying',
      buying: 'offersAutopay',
      question: {
        id: 'offer-autopay',
        question: 'What does "Pay automatically if the seller accepts" do?',
        check:
          'New on Dec 17, 2026 (Build 8). The paid path was not tested with a real charge. Read it again after the developer review.',
        answer: [
          'It is a box you can tick on the offer sheet. If the seller accepts, we charge your saved card right away: your offer plus the listed shipping. The sheet shows the most you will pay before you send the offer.',
          'You need a saved card under [Payment methods](paymentMethods) and a saved shipping address. You can save an address the next time you check out. The item has to ship to that address.',
          'Discount codes are not used on an automatic payment.',
          `If the charge does not go through, nothing is paid. The item is still held for you, and you have ${offers.holdHours} hours to pay yourself.`,
          'It is your choice each time. Leave the box unticked to pay yourself after the seller accepts.',
        ],
      },
    },
    {
      // Offers (Build 6): the server setting OFFERS. The seller's side.
      topic: 'selling',
      buying: 'offers',
      question: {
        id: 'offers-for-sellers',
        question: 'How do offers work for sellers?',
        check:
          'New on Dec 17, 2026 (Build 8). The fee sentence has to match the Fees page once the lawyer has approved the offer wording.',
        answer: [
          'Buyers can offer a lower price on your listing. "Allow offers" is on the sell form. Turn it off there if you only want your listed price.',
          `Offers are under Messages, on the Offers tab. You have ${offers.offerHours} hours to accept, decline or counter. A counter has to be more than the buyer's offer and less than your price.`,
          'On the sell form you can also set two amounts that only you see: accept right away at or above one amount, and decline right away below another.',
          `When an offer is accepted, your listing shows "On hold" while the buyer pays. The buyer has ${offers.holdHours} hours. If they don't pay, the hold ends and your listing is open again.`,
          `CapeSwap's ${sellerFee}% fee is worked out on the accepted amount, not on your listed price. Each offer shows about how much you get.`,
          `"Send offer to Hearts", on your own listing's page, sends one private lower price to everyone who hearted the listing. It has to be at least ${offers.hearts.minPercentOff}% off. It lasts ${offers.hearts.validHours} hours and the first to pay gets it. You can send one every ${offers.hearts.everyDays} days.`,
        ],
      },
    },
    {
      // Alerts (Build 7): the server setting ALERTS
      topic: 'buying',
      buying: 'alerts',
      question: {
        id: 'alerts',
        question: 'How do I get told when an item is listed?',
        check:
          'New on Dec 17, 2026 (Build 8). Alert emails need the email service settings on Render. Until they are set, finds show on the Alerts page only.',
        answer: [
          'Search for what you want, then press "Tell me when one is listed". It is on every search and category page, and also when a search finds nothing. We save your words and your filters.',
          'On a sold item, press "Tell me when another one is listed".',
          `You can save up to ${alerts.maxAlerts} alerts. You see them, pause them and delete them under [Alerts](alerts) in your account settings. What we found for you shows there too.`,
          `Your hearts and your wishlist get alerts with nothing to set up. We tell you when a new listing fits a wishlist item. For an item you hearted, we tell you when the price drops ${alerts.priceDropPercent}% or more, when the seller sends you a private price, and when an item that was on hold is for sale again.`,
          `We email you the first find for an alert right away. After that you get at most one email a day for each alert, and at most ${alerts.emailsPerDay} alert emails a day. Every email has a link to stop alert emails. You can also turn them off and on under [Email settings](emailSettings).`,
          'An alert looks for every word you typed, so a short search finds more.',
        ],
      },
    },
  ],

  // "Suggestions for you": the six popular links, in order. The first three show in the middle
  // column, the next three in the right column. "label" is a text key in en.json; "question"
  // is the id of the question the link opens.
  popular: [
    { label: 'HeroDrop.customerService.popular.itemNotArrived', question: 'item-not-arrived' },
    { label: 'HeroDrop.customerService.popular.fakeOrDamaged', question: 'report-problem' },
    { label: 'HeroDrop.customerService.popular.fees', question: 'how-fees-work' },
    { label: 'HeroDrop.customerService.popular.shipping', question: 'how-shipping-works' },
    { label: 'HeroDrop.customerService.popular.createAccount', question: 'create-account' },
    { label: 'HeroDrop.customerService.popular.resetPassword', question: 'reset-password' },
  ],

  // The pages an answer can link to, by name. "page" is the page's name in
  // src/routing/routeConfiguration.js; "policy" is one of the three policy pages. Pages that
  // need an account ask a signed-out visitor to sign in first, then open.
  links: {
    fees: { policy: 'fees' },
    shipping: { policy: 'shipping' },
    returns: { policy: 'returns' },
    login: { page: 'LoginPage' },
    signup: { page: 'SignupPage' },
    recoverPassword: { page: 'PasswordRecoveryPage' },
    orders: { page: 'InboxPage', params: { tab: 'orders' } },
    sales: { page: 'InboxPage', params: { tab: 'sales' } },
    cart: { page: 'CartPage' },
    search: { page: 'SearchPage' },
    sell: { page: 'NewListingPage' },
    listings: { page: 'ManageListingsPage' },
    payouts: { page: 'StripePayoutPage' },
    paymentMethods: { page: 'PaymentMethodsPage' },
    contactDetails: { page: 'ContactDetailsPage' },
    password: { page: 'PasswordChangePage' },
    profileSettings: { page: 'ProfileSettingsPage' },
    manageAccount: { page: 'ManageAccountPage' },
    // Build 8: the pages the offers and alerts answers point to
    offers: { page: 'InboxPage', params: { tab: 'offers' } },
    alerts: { page: 'CapeSwapAlertsPage' },
    emailSettings: { page: 'CapeSwapEmailSettingsPage' },
  },
};

// (The file ends with "module.exports" on purpose: the server reads it too, for the Ask
// CapeSwap help assistant. Keep it free of imports other than the settings files.)
module.exports = configHeroDropHelp;
