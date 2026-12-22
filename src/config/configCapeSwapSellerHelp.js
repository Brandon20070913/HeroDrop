// CapeSwap: Seller help, at /help/sellers (fix #40 of the "50 fixes" job): the questions sellers
// ask most.
//
// HOW TO EDIT (the same as the Customer Service page, configHeroDropHelp.js)
// - Change a question or an answer: edit its words between the quotes, save the file.
// - An answer is a list of lines. Each line in quotes is a paragraph. A line written as a list
//   of lines in square brackets ([ ... ]) shows as bullet points.
// - A link inside an answer is written [the words](where). "where" is one of:
//     #fees          another question on this page (its "id")
//     email          an email to CapeSwap's support address (set in configHeroDrop.js)
//     sell, listings ... one of the pages listed under "links" at the bottom of this file
// - "check" is a note for the owner only, never shown on the page: an answer that should be
//   checked. Delete the line once the answer is right.
// - The page's own words (title, buttons) are text keys starting with "HeroDrop.sellerHelp."
//   in src/translations/en.json.
//
// WHERE THE ANSWERS COME FROM
// The rules as the site works today: the numbers below are read from the settings files, so
// an answer changes when its setting changes. Change the Fees, Shipping rules and Returns and
// refunds pages and these answers together.
const money = require('./configMoney');
const guarantee = require('./configCapeSwapGuarantee');
const shipping = require('./configCapeSwapShipping');
const away = require('./configCapeSwapAway');
const help = require('./configHeroDropHelp');
const sealed = require('./configSealedProtection');
const sellerStats = require('../util/capeswapSellerStatsCore');
const trust = require('./configCapeSwapTrust');
// When an order is complete: the same sentence everywhere (configOrderCompletes.js)
const { ORDER_COMPLETES, ORDER_COMPLETES_AFTER_DELIVERY } = require('./configOrderCompletes');

const sellerFee = money.sellerFeePercent;
const shipDays = shipping.defaultShipDays;
const days = n => (n === 1 ? '1 day' : `${n} days`);
const usd = cents => `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`;
const feeOn = cents => Math.round((cents * sellerFee) / 100);
const EXAMPLE_ITEM = 10500;
const EXAMPLE_SHIPPING = 800;
const PRESET_NAMES = {
  comicCard: 'Comic or card',
  smallFigure: 'Small figure',
  boxedFigure: 'Boxed figure',
  statue: 'Statue',
  largeStatue: 'Large statue',
};
const presets = (shipping.presets || [])
  .filter(p => PRESET_NAMES[p.id])
  .map(p => `${PRESET_NAMES[p.id]} $${p.usd}`)
  .join(', ');

// The question about seller badges. Trust rebuild 3-1 (owner's decision 8): once the Trusted
// Seller badge is retired (configCapeSwapTrust.js, retireTrustedSeller), the answer is about the
// six seller badges, with the numbers from configCapeSwapTrust.js.
const badges = trust.sellerBadges || {};
// The ID badge's line. The badge is "ID checked" in every case (owner's choice, Dec 18 2026).
// While launch basics Build 3 is on, the page shows its one sentence (en.json
// "HeroDrop.launch.idChecked.sentence") in place of this line (SellerHelpPage.js).
const ID_BADGE_LINE = 'ID checked: your identity is confirmed on your Stripe payout account.';
const sellerBadgeQuestion =
  trust.switches?.retireTrustedSeller === true
    ? {
        id: 'seller-badges',
        question: 'How do I earn seller badges?',
        answer: [
          "Badges come from your real orders. CapeSwap checks them again every day, and a badge drops off when its rule is no longer met. They can't be bought.",
          [
            `Truth Teller (accurate descriptions): no "not as described" claims in your last ${badges.truthTellerLastSales} paid orders.`,
            ID_BADGE_LINE,
            `Speedster (fast shipper): you ship within ${days(
              badges.speedsterMaxBusinessDays
            ).replace('day', 'business day')} of payment on average, over your last ${
              badges.speedsterLastSales
            } shipped orders.`,
            `On Patrol (active seller): ${badges.onPatrolSales} or more completed sales in the last ${badges.onPatrolDays} days.`,
            `Fan Favorite (top rated): ${badges.fanFavoriteMinPositivePercent}% positive or better across at least ${badges.fanFavoriteMinReviews} reviews.`,
            `Team-Up (repeat buyers): ${badges.teamUpRepeatBuyers} or more buyers have ordered from you again.`,
          ],
          `Truth Teller and Speedster need at least ${badges.minCompletedSales} completed sales. Until your first ${badges.newSellerUntilSales} sales, your shop shows a "New seller" label.`,
          'The bottom of your profile shows every badge, its rule and how far along you are, for example "2 of 3 needed".',
        ],
      }
    : {
        id: 'trusted-seller',
        question: 'How do I get the Trusted Seller badge?',
        answer: [
          `After ${
            sellerStats.SALES_FOR_TRUSTED_BADGE
          } qualifying sales. A sale qualifies when the order is completed and the item price is ${usd(
            sellerStats.QUALIFYING_SALE_MIN_CENTS
          )} or more (shipping not included). Each buyer counts once, and orders sent to your own address don't count.`,
          `Your profile shows how far along you are, for example "7 of ${sellerStats.SALES_FOR_TRUSTED_BADGE} qualifying sales". Once you have the badge, it shows next to your @name on your shop and on every listing.`,
        ],
      };

// The question about seller ranks (Rival Radar, finding 5): Rookie, Hero and Legend, with the
// numbers from configCapeSwapTrust.js, the ones the daily rank job follows
// (util/capeswapRanksCore.js). Left out while ranks are switched off.
const ranks = trust.ranks || {};
const monthsOf = d => Math.max(1, Math.round(d / 30.4));
const fakesLine = max =>
  max > 0 ? `at most ${max} confirmed ${max === 1 ? 'fake' : 'fakes'}` : 'no confirmed fakes';
const sellerRankQuestions =
  trust.switches?.ranks === true
    ? [
        {
          id: 'seller-ranks',
          question: 'What are the seller ranks: Rookie, Hero and Legend?',
          answer: [
            `Your rank comes from your last ${monthsOf(
              ranks.days || 365
            )} months of selling. CapeSwap checks it again every day.`,
            [
              'Rookie: where every seller starts.',
              `Hero: ${ranks.hero.sellerSales} or more completed sales and ${ranks.hero.sellerMinPositivePercent}% or more positive reviews.`,
              `Legend: ${ranks.legend.sellerSales} or more completed sales, ${
                ranks.legend.sellerMinPositivePercent
              }% or more positive reviews and ${fakesLine(ranks.legend.sellerMaxConfirmedFakes)}.`,
            ],
            'Hero and Legend show as a frame around your profile photo. [See every badge and rank](badges).',
          ],
        },
      ]
    : [];

// "How and when do I get paid?": when the payout is sent. While launch basics Build 5 is on, the
// line in afterDeliveryLines (below) shows in its place (SellerHelpPage.js).
const GET_PAID_LINE = `CapeSwap holds the buyer's payment until the order is complete. ${ORDER_COMPLETES} Then the payout is sent to your bank account: the item price minus the ${sellerFee}% fee, plus the shipping you charged.`;
// The shipping button asks for the carrier and tracking number while Build 5 is on
const SHIP_STEP_LINE = 'Click "I\'ve shipped this order" on the sale page.';
const SHIP_STEP_LINE_AFTER_DELIVERY =
  'Click "I\'ve shipped this order" on the sale page and add the carrier and tracking number.';
const GET_PAID_LINE_AFTER_DELIVERY = `CapeSwap holds the buyer's payment until the order is complete. ${ORDER_COMPLETES_AFTER_DELIVERY} Then the payout is sent to your bank account: the item price minus the ${sellerFee}% fee, plus the shipping you charged.`;

// "How do I pick a price?": which CapeSwap sales price help counts as the same item. While seller
// reliability Build 5 is on, price help matches on category, cleaned-up title and item number, so
// the second line shows in place of the first (SellerHelpPage.js).
const PRICE_HELP_SALES_LINE =
  'once the same item has 3 or more completed CapeSwap sales, what they sold for. The same item means the same category and the same answers under "What is this item?" (for a comic: publisher, series, issue number and variant).';
const PRICE_HELP_SALES_LINE_SAME_ITEM =
  'once the same item has 3 or more completed CapeSwap sales, what they sold for. The same item means the same category, the same title and the same item number. Capital letters, spaces and punctuation don\'t matter, so "#001" and "1" are the same number. A listing with no item number shows no CapeSwap sales.';

// "What happens if a buyer opens a claim?": while sealed item protection is on (SEALED_PROTECTION),
// the lines in sealedLines (below) show in place of these, like on the Customer Service page. They
// say what the Returns and refunds page and the Seller Protection page say: change them together.
const CLAIM_REPORT_LINE = `The buyer reports it within ${days(
  guarantee.reportDays
)} of delivery, with photos.`;
const CLAIM_SEND_BACK_LINE = `If CapeSwap decides for the buyer, they send the item back within ${days(
  guarantee.sendBackDays
)}.`;
const CLAIM_REFUND_LINE =
  'When tracking shows it is on its way, the order is cancelled and the buyer gets a full refund. You pay no fee on a refunded order.';

const configCapeSwapSellerHelp = {
  idBadgeLine: ID_BADGE_LINE,
  // Launch basics, Build 5 (payout after delivery): while it is on, these lines show in place
  // of the ones they follow
  afterDeliveryLines: {
    [GET_PAID_LINE]: GET_PAID_LINE_AFTER_DELIVERY,
    [SHIP_STEP_LINE]: SHIP_STEP_LINE_AFTER_DELIVERY,
  },
  // Seller reliability, Build 5 (sale records): while it is on, this line shows in place of the
  // one it follows
  sameItemLines: {
    [PRICE_HELP_SALES_LINE]: PRICE_HELP_SALES_LINE_SAME_ITEM,
  },
  // While sealed item protection is on, these lines show in place of the ones they follow
  sealedLines: {
    [CLAIM_REPORT_LINE]: `${CLAIM_REPORT_LINE} A claim about a factory sealed item also needs their unboxing video, except when the item never arrived.`,
    [CLAIM_SEND_BACK_LINE]: `If CapeSwap approves a return, you add a prepaid return label within ${days(
      sealed.days.returnLabel
    )}. You pay for the label. The buyer ships the item back within ${days(
      sealed.days.returnShip
    )}. If they don't, the claim closes and you are paid.`,
    [CLAIM_REFUND_LINE]: `When the return arrives, you have ${days(
      sealed.days.returnCheck
    )} to check it. If it matches what you sent, or you don't answer, the buyer gets a full refund and you pay no fee. If you say it doesn't match, CapeSwap decides. A swapped or damaged return is denied: you are paid and the buyer is banned. See [Returns and refunds](returns).`,
  },
  questions: [
    {
      id: 'how-to-list',
      question: 'How do I list an item?',
      answer: [
        'Click [Sell](sell) at the top of the page. Add the title and the item details, the price, your shipping price and at least one photo, then click "Publish listing". Listing is free.',
        'After it is live, you can add more, such as its care and box condition, to raise its trust level. Each listing shows what is still missing.',
      ],
      check:
        'The steps depend on which features are switched on, so the answer stays general. Check it against the editor once the launch features are set.',
    },
    {
      id: 'fees',
      question: 'What does it cost to sell?',
      answer: [
        `Listing is free. When an item sells, CapeSwap keeps ${sellerFee}% of the item price. There is no monthly fee and no fee on the shipping you charge. The fee comes out of your payout automatically.`,
        `For example, on a ${usd(EXAMPLE_ITEM)} item with ${usd(
          EXAMPLE_SHIPPING
        )} shipping, you get ${usd(EXAMPLE_ITEM - feeOn(EXAMPLE_ITEM) + EXAMPLE_SHIPPING)}: ${usd(
          EXAMPLE_ITEM
        )} − ${usd(feeOn(EXAMPLE_ITEM))} fee + ${usd(EXAMPLE_SHIPPING)} shipping.`,
        'Discounts never come out of your money. When a buyer gets money off, CapeSwap pays for it. See the [Fees page](fees).',
      ],
    },
    {
      id: 'get-paid',
      question: 'How and when do I get paid?',
      answer: [
        "Payments are handled by Stripe. Before your first listing goes live, add your [payout details](payouts) and finish on Stripe's page, where you verify your identity and add your bank account.",
        GET_PAID_LINE,
      ],
      check:
        "How many days the money then takes to reach the bank isn't written anywhere on the site: it depends on the Stripe payout schedule. Add it once you know it.",
    },
    {
      id: 'pricing',
      question: 'How do I pick a price?',
      answer: [
        'On the price step you see what buyers pay and what you get after the fee. Under "Price help":',
        [
          'if you enter the original retail price, how your price compares with it,',
          PRICE_HELP_SALES_LINE,
        ],
        'When the AI price estimate is on, you can also ask for a price range. It is an estimate based on the item and condition, not CapeSwap sales data.',
      ],
      check:
        'The AI price range shows only once AI_PRICE_ESTIMATE_ENABLED=true is set on Render. CapeSwap sales show only for items whose seller answered "What is this item?" (while seller reliability Build 5 is on: only for listings with an item number).',
    },
    {
      id: 'ship-time',
      question: 'How fast do I need to ship?',
      answer: [
        `Within ${shipDays} business days of the order being paid. You get an email when an item sells, and the sale shows in your [sales](sales).`,
        [
          'Send the tracking number in the order chat the day it ships. An order with no tracking number counts as not shipped.',
          SHIP_STEP_LINE,
        ],
        `If an order hasn't shipped after ${shipDays} business days, the buyer can ask CapeSwap to cancel it for a full refund.`,
      ],
    },
    {
      id: 'shipping-price',
      question: 'How do I set my shipping price?',
      answer: [
        `On the Delivery step, type the shipping fee for one item, or tap a Quick pick (${presets}) and change it if you like.`,
        'The buyer pays the shipping at checkout, with the item. CapeSwap takes no fee on shipping: you get all of it.',
      ],
    },
    {
      id: 'signature',
      question: 'When do I need signature confirmation and insurance?',
      answer: [
        `When the item price is over $${shipping.signatureAndInsuranceOverUSD}: ship it with signature confirmation and insurance for the full price. See the [Shipping rules](shipping).`,
        'Include what they cost in your shipping price.',
      ],
      check:
        "The Shipping rules say signature and insurance are required over $500, but not who pays. The answer tells the seller to include the cost in the shipping price, as the shipping helper's estimate does. Check it matches your Shipping rules page.",
    },
    {
      id: 'returns',
      question: 'Do I have to accept returns?',
      answer: [
        'No. A sale is final unless the CapeSwap Guarantee covers it: the item never arrived, is fake or a bootleg, is not what the listing said, or arrived broken.',
        'You can choose to accept returns and say so in your listing. Then the buyer pays the return shipping and sends the item back in the same condition, and CapeSwap cancels the order and refunds them. See [Returns and refunds](returns).',
      ],
      check:
        'There is no "accepts returns" setting on the listing, so the answer says to write it in the listing. Check this is how you want sellers to do it.',
    },
    {
      id: 'claims',
      question: 'What happens if a buyer opens a claim?',
      answer: [
        [
          CLAIM_REPORT_LINE,
          `You have ${days(
            guarantee.sellerAnswerDays
          )} to answer with your side and your photos: reply in the order chat and [email us](email) the photos.`,
          `CapeSwap decides within ${days(
            guarantee.decideDays
          )} by comparing the photos with the listing.`,
        ],
        CLAIM_SEND_BACK_LINE,
        CLAIM_REFUND_LINE,
        'If CapeSwap decides for you, the order is marked received and you are paid.',
      ],
      check:
        'How a seller sends their side is not written elsewhere: the answer says the order chat plus an email with photos, like the buyer side. Check it matches how your team works claims.',
    },
    sellerBadgeQuestion,
    ...sellerRankQuestions,
    {
      id: 'ebay',
      question: 'Can I bring my eBay listings over?',
      answer: [
        'Yes. On eBay, open Seller Hub, then Reports, then Downloads, and download the report of your active listings (a CSV file). Upload it on [Import your listings](importListings).',
        'Each item becomes a CapeSwap draft. You add your own photos and check each draft before it goes live.',
      ],
      check:
        'Import your listings uses the AI, so it works only while AI_IMPORT_ENABLED=true is set on Render. If it stays off at launch, take this question out.',
    },
    {
      id: 'taxes',
      question: 'Will I get a tax form?',
      answer: [
        'If you sell more than $20,000 and more than 200 items in a year, Stripe sends you a 1099-K tax form.',
        'You can download a list of your completed sales for any year from your [sales](sales): the date, the item, the sale price, the shipping, the CapeSwap fee and the amount paid out to you.',
      ],
      check:
        'Some states send the form from lower amounts, and Stripe sends it only once 1099 tax forms are set up for connected accounts in the Stripe Dashboard. Ask your accountant whether to add a line about state rules.',
    },
    {
      id: 'away',
      question: "Can I pause my shop while I'm away?",
      answer: [
        `Yes. In [Profile settings](profileSettings), under Away mode, pick the day you're back (up to ${away.maxDays} days ahead) and click "Turn on away mode". Your open listings close, and your profile shows "Away until" that date.`,
        'On that date they open again by themselves. Back sooner? Click "I\'m back: open my listings".',
        `Orders you already have still need to ship within ${shipDays} business days.`,
      ],
      check:
        'Away mode shows only once CAPESWAP_AWAY_MODE_ENABLED=true is set on Render. If it stays off at launch, take this question out.',
    },
    {
      id: 'what-not-to-sell',
      question: "What can't I sell?",
      answer: [
        "See [What you can't sell](prohibitedItems). Among them: counterfeits and bootlegs, recasts, fan-made or custom items that use characters or logos without a license, digital codes and copies, and items you don't have in hand.",
        `When you list an item, you confirm you have it in hand and can ship it within ${shipDays} business days.`,
      ],
    },
    {
      id: 'sold-elsewhere',
      question: 'I sold an item somewhere else. What do I do?',
      answer: [
        'On [Your listings](listings), click "Sold somewhere else" on that item. It closes right away, so nobody can buy it here. Clicked it by mistake? Click "Undo".',
      ],
    },
  ],

  // Where the links in the answers go: the Customer Service page's list, and a few more
  links: {
    ...help.links,
    importListings: { page: 'CapeSwapEbayImportPage' },
    badges: { page: 'BadgeGuidePage' },
    prohibitedItems: { page: 'ProhibitedItemsPage' },
    customerService: { page: 'CustomerServicePage' },
  },
};

module.exports = configCapeSwapSellerHelp;
