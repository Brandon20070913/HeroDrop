/**
 * CapeSwap private notes: what the server wrote down about the signed-in member (who joined
 * through their invite link, what a creator earned, which emails are off). Everyone can read a
 * member's metadata, so the notes are in private data, which only the member and the server can
 * read (server/api-util/capeswapPrivate/memberNotes.js).
 */

/**
 * One of the signed-in member's notes.
 *
 * @param {Object} currentUser
 * @param {string} key
 * @returns {*} undefined when there is none
 */
export const ownNoteOf = (currentUser, key) => {
  const { privateData, metadata } = currentUser?.attributes?.profile || {};
  // Metadata: a note from before December 2026 that the server hasn't moved yet
  return privateData?.[key] ?? metadata?.[key] ?? undefined;
};
