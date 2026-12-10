/**
 * CapeSwap Collector fact tags (22 features, 21): the rules.
 *
 * A listing can carry up to five collector facts: Key issue, Retired, Exclusive, Chase and
 * Variant cover, plus a short note for a key issue ("1st appearance of Venom"). The seller
 * ticks them in the listing form. The AI may suggest them; it never adds one itself.
 *
 *   publicData.factTags      ['key-issue', 'chase']
 *   publicData.keyIssueNote  '1st appearance of Venom'
 *
 * Some of these facts were already asked by older Console fields, each for a few categories
 * only ("Comic features" has Key issue and Variant cover, "Edition type" has Exclusive and
 * Chase, "Retired" has Retired). So that nothing is asked twice and the search filters people
 * already use keep working:
 *  - a listing saved before this feature gets its tags from those older fields
 *  - the listing form leaves those choices out of the older fields
 *  - saving the form keeps the older fields in step with the tags, where they apply
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with simple
 * syntax on purpose: keep it free of imports and of React.
 */

var KEY_ISSUE = 'key-issue';

// tag => where an older Console field holds the same fact
var OLDER_FIELDS = {
  'key-issue': { field: 'comicFeatures', option: 'key-issue', multi: true },
  'variant-cover': { field: 'comicFeatures', option: 'variant-cover', multi: true },
  exclusive: { field: 'editionType', option: 'exclusive', multi: true },
  chase: { field: 'editionType', option: 'chase', multi: true },
  // One answer of two: "retired" or "current"
  retired: { field: 'retired', option: 'retired', multi: false, other: 'current' },
};

function isList(value) {
  return Object.prototype.toString.call(value) === '[object Array]';
}

/**
 * The tags in the owner's order, without repeats or anything that isn't a tag.
 *
 * @param {*} value what was sent or saved
 * @param {Array<string>} allowed the tag ids (config/configFeatures22.js, factTags)
 * @returns {Array<string>}
 */
function cleanFactTags(value, allowed) {
  var sent = isList(value) ? value : [];
  return (allowed || []).filter(function(tag) {
    return sent.indexOf(tag) !== -1;
  });
}

/**
 * The key issue note: one line, no odd characters, at most `max` characters.
 */
function cleanKeyIssueNote(text, max) {
  if (typeof text !== 'string') {
    return '';
  }
  var tidy = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(tidy)
    .slice(0, max || 60)
    .join('')
    .trim();
}

/**
 * The tags the older Console fields say.
 */
function olderFactTags(publicData, allowed) {
  var data = publicData || {};
  return (allowed || []).filter(function(tag) {
    var source = OLDER_FIELDS[tag];
    if (!source) {
      return false;
    }
    var value = data[source.field];
    return source.multi
      ? isList(value) && value.indexOf(source.option) !== -1
      : value === source.option;
  });
}

/**
 * A listing's tags: what the seller ticked, or for a listing saved before this feature, what
 * its older fields say.
 */
function factTagsOf(publicData, allowed) {
  var data = publicData || {};
  return isList(data.factTags)
    ? cleanFactTags(data.factTags, allowed)
    : olderFactTags(data, allowed);
}

/**
 * The key issue note, only on a listing tagged Key issue.
 */
function keyIssueNoteOf(publicData, allowed, max) {
  var data = publicData || {};
  return factTagsOf(data, allowed).indexOf(KEY_ISSUE) !== -1
    ? cleanKeyIssueNote(data.keyIssueNote, max)
    : '';
}

/**
 * The listing form's older fields without the choices the tags ask now: "Comic features"
 * keeps First appearance and Signed, "Edition type" keeps Numbered, Convention and Signed,
 * and "Retired" is not asked at all.
 *
 * @param {Array<Object>} listingFields Console listing fields
 * @returns {Array<Object>}
 */
function withoutFactTagChoices(listingFields) {
  var hidden = {};
  var whole = {};
  Object.keys(OLDER_FIELDS).forEach(function(tag) {
    var source = OLDER_FIELDS[tag];
    if (source.multi) {
      hidden[source.field] = (hidden[source.field] || []).concat(source.option);
    } else {
      whole[source.field] = true;
    }
  });
  return (listingFields || [])
    .filter(function(field) {
      return !(field && whole[field.key]);
    })
    .map(function(field) {
      var options = field && hidden[field.key];
      if (!options || !isList(field.enumOptions)) {
        return field;
      }
      return Object.assign({}, field, {
        enumOptions: field.enumOptions.filter(function(o) {
          return options.indexOf(o.option) === -1;
        }),
      });
    });
}

/**
 * What saving the tags changes in the older fields, so the two never disagree.
 *
 * @param {Array<string>} tags the tags ticked now
 * @param {Object} fieldValues the older fields' values as the form saves them
 * @param {Array<string>} applies the keys of the older fields this listing's category has
 * @returns {Object} public data keys to save on top
 */
function olderFieldsFor(tags, fieldValues, applies) {
  var values = fieldValues || {};
  var out = {};
  Object.keys(OLDER_FIELDS).forEach(function(tag) {
    var source = OLDER_FIELDS[tag];
    if ((applies || []).indexOf(source.field) === -1) {
      return;
    }
    var ticked = tags.indexOf(tag) !== -1;
    if (source.multi) {
      var now = source.field in out ? out[source.field] : values[source.field];
      var list = (isList(now) ? now : []).filter(function(option) {
        return option !== source.option;
      });
      out[source.field] = ticked ? list.concat(source.option) : list;
    } else if (ticked) {
      out[source.field] = source.option;
    } else {
      // Not ticked says nothing about "current": an earlier "current" answer is kept
      out[source.field] = values[source.field] === source.other ? source.other : null;
    }
  });
  return out;
}

/**
 * Does a listing match a search for tags ("has any of")? Used in the browser while the
 * search can't filter on the tags itself.
 */
function hasAnyFactTag(publicData, wanted, allowed) {
  var tags = factTagsOf(publicData, allowed);
  return (wanted || []).some(function(tag) {
    return tags.indexOf(tag) !== -1;
  });
}

module.exports = {
  KEY_ISSUE: KEY_ISSUE,
  OLDER_FIELDS: OLDER_FIELDS,
  cleanFactTags: cleanFactTags,
  cleanKeyIssueNote: cleanKeyIssueNote,
  olderFactTags: olderFactTags,
  factTagsOf: factTagsOf,
  keyIssueNoteOf: keyIssueNoteOf,
  withoutFactTagChoices: withoutFactTagChoices,
  olderFieldsFor: olderFieldsFor,
  hasAnyFactTag: hasAnyFactTag,
};
