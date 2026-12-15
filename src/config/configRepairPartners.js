// CapeSwap Repair Desk (20): the repair partners on the "Fix it instead" page (/repair).
//
// Repair partners are independent businesses. The page says so at the top, and asks buyers to
// get a quote before they send anything. Listing a partner here doesn't change any refund or
// claim rule: it is an extra option, not a replacement for a refund.
//
// While the list is empty, the page says: "Repair partners are coming soon. Do you fix statues
// or figures? Email partners@capeswap.com." Nothing on the site links to it then (user friction
// 50): the "Something broke later? Fix it instead" links on item pages, the claim form and the
// help center come back by themselves once one partner is added here. The page itself stays at
// /repair, so its address can still be sent to repair businesses.
//
// To add a partner, copy the example below into the list (remove the two slashes at the start
// of each line), fill it in, save, and deploy:
//
//   {
//     id: 'hero-fix',                    // short, lowercase, unique: letters, numbers, dashes
//     name: 'Hero Fix Studio',           // the business name
//     fixes: 'Statues, busts and resin figures: breaks, paint touch-ups, missing parts',
//     area: 'Portland, OR',              // where they are; leave '' for mail-in only
//     mailIn: true,                      // true when they take repairs by mail
//     startingPriceCents: 4500,          // "From $45": US dollars, in cents
//     photo: '/static/repair/hero-fix.jpg',
//     contact: 'https://herofix.example.com/quote',
//   },
//
// photo: a picture saved in the folder public/static/repair/ of this project. A picture on
// another website also needs that website added to server/csp.js, or staging blocks it.
// contact: a web address starting with https://, or an email as mailto:name@example.com.
// A partner with a missing name, "fixes" or contact link is left off the page.
//
// (The file ends with "module.exports" on purpose: the same form as configFirsts.js.)
const configRepairPartners = {
  // Where repair businesses write to join
  partnersEmail: 'partners@capeswap.com',

  partners: [
    // The partners go here
  ],
};

module.exports = configRepairPartners;
