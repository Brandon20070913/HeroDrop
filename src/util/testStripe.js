// For tests only: a stand-in for Stripe's page object, window.Stripe(publishableKey).
//
// It remembers which fields the page asked for ("created") and lets a test say "Stripe reports
// that this field changed", the way Stripe's real fields report to the page. No card details
// exist anywhere in it.

/**
 * @param {Object} [options]
 * @param {boolean} [options.withFocus] false: fields that cannot be focused from outside, like
 *   the simple stand-in used by the older checkout tests
 * @returns {{ elements: Function, created: Array<Object> }} "created" lists the fields in the
 *   order the page asked for them. Each has "type", "options", jest.fn() versions of mount,
 *   unmount, addEventListener and removeEventListener, and two helpers for tests:
 *   report(name, event) and listenerCount(name).
 */
export const fakeStripe = ({ withFocus = true } = {}) => {
  const created = [];
  const elements = jest.fn(() => ({
    create: jest.fn((type, options) => {
      const listeners = {};
      const element = {
        type,
        options,
        mount: jest.fn(),
        unmount: jest.fn(),
        update: jest.fn(),
        addEventListener: jest.fn((name, fn) => {
          listeners[name] = [...(listeners[name] || []), fn];
        }),
        removeEventListener: jest.fn((name, fn) => {
          listeners[name] = (listeners[name] || []).filter(listener => listener !== fn);
        }),
        // What Stripe would tell the page
        report: (name, event) => (listeners[name] || []).forEach(fn => fn(event)),
        listenerCount: name => (listeners[name] || []).length,
      };
      if (withFocus) {
        element.focus = jest.fn();
      }
      created.push(element);
      return element;
    }),
  }));
  return { elements, created };
};
