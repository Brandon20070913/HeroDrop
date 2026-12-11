/**
 * HeroDrop: small helpers for showing a listing the HeroDrop way.
 * They are used by the listing card and the item page, so both read the same Console fields
 * and follow the same rules.
 */

import { constructQueryParamName } from './search';
import { gradeName, gradedLabelOf, isTrustSwitchOn } from './capeswapGrades';

// The IDs of the listing fields in Console > Listings > Listing fields.
export const LISTING_FIELD_UNIVERSE = 'universe';
export const LISTING_FIELD_CONDITION = 'condition';
export const LISTING_FIELD_GRADE = 'grade';

// A listing shows the NEW tag for this many days after it was posted.
export const NEW_LISTING_DAYS = 7;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

/**
 * The label the owner wrote in Console for the option a seller picked in a listing field.
 * E.g. getListingFieldLabel(config.listing.listingFields, 'universe', { universe: 'dc' }) => 'DC'
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {string} fieldKey the ID of the listing field
 * @param {Object?} publicData the listing's public data
 * @returns {string|null} the option's label, or null when the listing has no known value for it
 */
export const getListingFieldLabel = (listingFields, fieldKey, publicData) => {
  const value = publicData?.[fieldKey];
  if (value == null || value === '') {
    return null;
  }
  const field = (listingFields || []).find(f => f.key === fieldKey);
  const option = (field?.enumOptions || []).find(o => `${o.option}` === `${value}`);
  return option?.label || null;
};

/**
 * The small line under a listing's title: "Universe · Condition".
 * When the listing has a grade, the grade is shown in place of the condition.
 * A part the listing does not have is left out.
 *
 * CapeSwap trust rebuild (2-1): with the five grades on, a professionally graded item shows
 * its grading company and score ("CGC 9.8") in place of the condition. That needs intl.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {Object?} publicData the listing's public data
 * @param {Object?} intl
 * @returns {Array<string>} the labels to show, in order (0 to 2 of them)
 */
export const getListingMetaLabels = (listingFields, publicData, intl) => {
  const universe = getListingFieldLabel(listingFields, LISTING_FIELD_UNIVERSE, publicData);
  const grade =
    intl && isTrustSwitchOn('fiveGrades')
      ? gradedLabelOf(publicData, intl, listingFields)
      : getListingFieldLabel(listingFields, LISTING_FIELD_GRADE, publicData);
  const condition = getListingFieldLabel(listingFields, LISTING_FIELD_CONDITION, publicData);
  return [universe, grade || condition].filter(label => !!label);
};

/**
 * Trust rebuild 3-1: the line on a seller profile's listing card, "Like New · Opened": the grade
 * ("CGC 9.8" for a graded item, else the condition) and the box. A part the listing does not
 * have is left out.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {Object?} publicData the listing's public data
 * @param {Object} intl
 * @returns {Array<string>} 0 to 2 labels
 */
export const getGradeAndBoxLabels = (listingFields, publicData, intl) => {
  if (!publicData || !intl) {
    return [];
  }
  const graded = gradedLabelOf(publicData, intl, listingFields);
  const grade =
    graded ||
    gradeName(intl, publicData.condition) ||
    getListingFieldLabel(listingFields, LISTING_FIELD_CONDITION, publicData);
  const boxId = publicData.box ? `HeroDrop.condition.box.${publicData.box}` : null;
  const box =
    !graded && boxId && typeof intl.messages?.[boxId] === 'string'
      ? intl.formatMessage({ id: boxId })
      : null;
  // "New / Sealed · Sealed" says the same thing twice: the box is left out when the grade
  // already names it
  const repeatsGrade = !!grade && !!box && grade.toLowerCase().includes(box.toLowerCase());
  return [grade, repeatsGrade ? null : box].filter(label => !!label);
};

/**
 * Was the listing posted in the last 7 days?
 *
 * @param {Date|string?} createdAt the listing's createdAt
 * @param {Date?} now the moment to compare with. Defaults to this moment.
 * @returns {boolean} true when the NEW tag should show
 */
export const isNewListing = (createdAt, now = new Date()) => {
  if (!createdAt) {
    return false;
  }
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const age = now.getTime() - created.getTime();
  return !Number.isNaN(age) && age >= 0 && age < NEW_LISTING_DAYS * DAY_IN_MS;
};

/**
 * The seller's name as shown on cards and the item page: the display name,
 * with "@" in front only when the name has no spaces (so it reads as a handle).
 *
 * @param {string?} displayName the seller's display name
 * @returns {string} the name to show, or '' when there is none
 */
export const formatSellerName = displayName => {
  const name = typeof displayName === 'string' ? displayName.trim() : '';
  if (!name) {
    return '';
  }
  return /\s/.test(name) || name.charAt(0) === '@' ? name : `@${name}`;
};

/**
 * Which of the four pastel tiles a listing gets while its photo loads, or when it has none.
 * The same listing always gets the same color.
 *
 * @param {string?} id the listing's id
 * @returns {number} 0, 1, 2 or 3
 */
export const getPlaceholderTintIndex = id => {
  const text = typeof id === 'string' ? id : '';
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    sum += text.charCodeAt(i);
  }
  return sum % 4;
};

/**
 * The listing's category as a path from the top level down, with the search each step stands for.
 * E.g. [{ id: 'comics', name: 'Comics', search: { pub_categoryLevel1: 'comics' } }]
 * It is read from the listing's public data and the categories the owner made in Console.
 *
 * @param {Object?} categoryConfiguration config.categoryConfiguration
 * @param {Object?} publicData the listing's public data
 * @returns {Array<{ id: string, name: string, search: Object }>} empty when the listing has no known category
 */
export const getListingCategoryPath = (categoryConfiguration, publicData) => {
  const { key = 'categoryLevel', scope = 'public', categories = [] } = categoryConfiguration || {};
  const path = [];
  let options = categories;
  let search = {};

  for (let level = 1; Array.isArray(options) && options.length > 0; level++) {
    const selected = publicData?.[`${key}${level}`];
    const found = selected ? options.find(category => category.id === selected) : null;
    if (!found) {
      break;
    }
    search = { ...search, [constructQueryParamName(`${key}${level}`, scope)]: found.id };
    path.push({ id: found.id, name: found.name, search });
    options = found.subcategories;
  }
  return path;
};

/**
 * The search that finds listings with the same value in a listing field as this listing,
 * e.g. getListingFieldSearch(config.listing.listingFields, 'universe', { universe: 'dc' })
 * => { pub_universe: 'dc' }
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {string} fieldKey the ID of the listing field
 * @param {Object?} publicData the listing's public data
 * @returns {Object|null} search parameters, or null when the field cannot be searched by
 *   (the owner has not made it a filter) or the listing has no known value for it
 */
export const getListingFieldSearch = (listingFields, fieldKey, publicData) => {
  const field = (listingFields || []).find(f => f.key === fieldKey);
  const isSearchable = field?.filterConfig?.indexForSearch === true;
  if (!isSearchable || !getListingFieldLabel(listingFields, fieldKey, publicData)) {
    return null;
  }
  return {
    [constructQueryParamName(fieldKey, field.scope || 'public')]: `${publicData[fieldKey]}`,
  };
};
