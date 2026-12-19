/**
 * Keyboard support for a span that acts as a button (role="button" with tabIndex 0):
 * Enter and Space run the handler, as they do on a real button.
 *
 * A held-down key repeats keydown events; those repeats are ignored, so holding Enter
 * does not send the same request again and again. Space would scroll the page, so its
 * default action is stopped.
 *
 * @param {Function} handler called with the keyboard event
 * @returns {Function} onKeyDown handler
 */
export const activateOnEnterOrSpace = handler => e => {
  const isActivationKey = e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';
  if (!isActivationKey) {
    return;
  }
  e.preventDefault();
  if (!e.repeat) {
    handler(e);
  }
};
