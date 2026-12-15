/**
 * CapeSwap Repair Desk (20): the partners from src/config/configRepairPartners.js, checked, and
 * which listings get "Something broke later? Fix it instead".
 */
import configFirsts from '../config/configFirsts';
import configRepairPartners from '../config/configRepairPartners';
import { cleanBoxFlaws } from './capeswapFirstsCore';
import { categoryHasBox } from './capeswapCondition';
import { isProfessionallyGraded } from './capeswapGradesCore';

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,59}$/;
const PHOTO_PATTERN = /^(\/static\/[A-Za-z0-9/_.-]+|https:\/\/[^\s"'<>]+)$/;
const CONTACT_PATTERN = /^(https:\/\/[^\s"'<>]+|mailto:[^\s"'<>@]+@[^\s"'<>@]+)$/;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * The partners that can show: a name, what they fix and a contact link at least.
 *
 * @param {Array<Object>} partners configRepairPartners.partners
 * @returns {Array<Object>} { id, name, fixes, area, mailIn, startingPriceCents|null,
 *   photo|null, contact }
 */
export const cleanPartners = partners => {
  const seen = new Set();
  return (Array.isArray(partners) ? partners : [])
    .map((p, i) => {
      const name = text(p?.name, 80);
      const fixes = text(p?.fixes, 240);
      const contact = text(p?.contact, 300);
      if (!name || !fixes || !CONTACT_PATTERN.test(contact)) {
        return null;
      }
      const id = ID_PATTERN.test(p.id || '') ? p.id : `partner-${i + 1}`;
      if (seen.has(id)) {
        return null;
      }
      seen.add(id);
      const cents = p.startingPriceCents;
      const photo = text(p.photo, 300);
      return {
        id,
        name,
        fixes,
        area: text(p.area, 80),
        mailIn: p.mailIn === true,
        startingPriceCents: Number.isInteger(cents) && cents > 0 ? cents : null,
        photo: PHOTO_PATTERN.test(photo) ? photo : null,
        contact,
      };
    })
    .filter(Boolean);
};

/**
 * User friction 50: is at least one partner listed? Until one is, nothing links to the
 * "Fix it instead" page, which would only say "Repair partners are coming soon". The page itself
 * stays at /repair, for repair businesses to find out how to join. The links come back by
 * themselves once a partner is added to src/config/configRepairPartners.js.
 *
 * @param {Array<Object>?} partners configRepairPartners.partners by default
 * @returns {boolean}
 */
export const hasRepairPartners = (partners = configRepairPartners.partners) =>
  cleanPartners(partners).length > 0;

// Conditions at Like new or better (graded items are on their own scale)
const LIKE_NEW_OR_BETTER = ['new-sealed', 'new', 'like-new', 'graded'];

/**
 * True for a listing with box flaws marked, or a condition below Like new.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const showsRepairLink = listing => {
  const publicData = listing?.attributes?.publicData || {};
  // Box flaws count only for an item that comes in a box (not comics)
  const flaws = categoryHasBox(publicData)
    ? cleanBoxFlaws(publicData.boxFlaws, {
        maxDots: configFirsts.boxMapMaxDots,
        noteMax: configFirsts.boxMapNoteMaxLength,
        imageCount: (listing?.images || []).length || Infinity,
      })
    : [];
  const condition = publicData.condition;
  // A professionally graded item stays sealed in its case: no repair link for its grade
  const belowLikeNew =
    typeof condition === 'string' &&
    !!condition &&
    !LIKE_NEW_OR_BETTER.includes(condition) &&
    !isProfessionallyGraded(publicData);
  return flaws.length > 0 || belowLikeNew;
};
