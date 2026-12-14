// CapeSwap launch basics, Build 4: the words for the Seller Protection page (/seller-protection)
// and for the "Lost or broken in shipping" part added to the Shipping rules page.
//
// Brandon writes these words. Every text below is a placeholder until he pastes his final
// wording. While any text still has "[PLACEHOLDER" in it:
// - the page tells Google not to list it (and so does the Shipping rules page while the
//   lost-or-broken part is a placeholder), and
// - the Ask CapeSwap help assistant does not read it.
//
// Nothing here shows until Build 4 is switched on (configLaunchBasics.js, "sellerProtection").
//
// The texts use the same markdown as the pages in Console: "## " starts a heading, "- " a list
// item, "**words**" is bold and "[words](/p/fees)" is a link.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain
// list of words.)
const configSellerProtectionWording = {
  page: {
    // The page's heading, also used in the browser tab
    title: 'Seller Protection',
    // Under the heading, like "Last updated December 4, 2026" on the Shipping rules page
    updated: '[PLACEHOLDER: the "Last updated" date]',
    // One sentence for search results and link previews
    description: '[PLACEHOLDER: one sentence about this page]',
    // The first box, like "the short version" on the Shipping rules page
    shortVersionTitle: 'the short version',
    shortVersion: '[PLACEHOLDER: the short version, from Brandon]',
    // The rest of the page
    text: "**[PLACEHOLDER]** Brandon's final Seller Protection wording goes here.",
  },
  lostOrBroken: {
    // The heading of the new part on the Shipping rules page
    title: 'Lost or broken in shipping',
    text: "**[PLACEHOLDER]** Brandon's final wording for lost or broken items goes here.",
  },
};

module.exports = configSellerProtectionWording;
