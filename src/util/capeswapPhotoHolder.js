/**
 * CapeSwap photo holders (22 features, 16 and 22): a place inside Sharetribe to keep a photo
 * that is not a listing photo or a profile picture, so no outside storage is needed.
 *
 * Sharetribe keeps a photo only while it belongs to a listing or a profile. A "holder" is a
 * draft listing that is never published: it has a title, the photos and one mark
 * (publicData.capeswapHolder) that says what it holds. A draft is never in search, never on
 * a shop, and only its owner (and this server) can read it. The photo itself gets a normal
 * Sharetribe photo address, which works anywhere.
 *
 * "Manage listings" and the shop pages ask Sharetribe for the listing types in Console only,
 * so a holder never shows up there. The server's listing checks skip holders too.
 */
export const HOLDER_KEY = 'capeswapHolder';
export const HOLDER_SHOP_BANNER = 'shop-banner';
export const HOLDER_SHELF_SHOT = 'shelf-shot';

// Sharetribe's own photo host: the only one a saved photo address may point to
const PHOTO_HOST = 'https://sharetribe.imgix.net/';

/**
 * Is this the address of a photo kept by Sharetribe? Anything else is never shown.
 */
export const isOwnPhotoUrl = url => typeof url === 'string' && url.startsWith(PHOTO_HOST);

export const isHolderListing = listing => !!listing?.attributes?.publicData?.[HOLDER_KEY];
