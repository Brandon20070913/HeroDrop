// For tests only: a stand-in for Stripe's page object, window.Stripe(publishableKey).
//
// It remembers which fields the page asked for ("created") and lets a test say "Stripe reports
// that this field changed", the way Stripe's real fields report to the page. No card details
// exist anywhere in it.

/**
 * @param {Object} [options]
 * @param {boolean} [options.withFocus] false: fields that cannot be focused from outside, like
 *   the simple stand-in used by the older checkout tests
 * @param {Object|null|Promise} [options.wallet] CapeSwap Apple Pay and Google Pay: with it the
 *   stand-in also has Stripe's payment request (the wallet button). The value is what
 *   canMakePayment() answers: { applePay: false, googlePay: true }, null for a browser without a
 *   wallet, or a promise of one of these.
 * @returns {{ elements: Function, created: Array<Object> }} "created" lists the fields in the
 *   order the page asked for them. Each has "type", "options", jest.fn() versions of mount,
 *   unmount, addEventListener and removeEventListener, and two helpers for tests:
 *   report(name, event) and listenerCount(name). With "wallet" there is also paymentRequest()
 *   and "requests", the payment requests the page made, each with report(name, event) too.
 *   "groups" lists what each elements() call returned, with the "options" it was called with
 *   and jest.fn() versions of update and submit (CapeSwap Apple Pay and Google Pay on Stripe's
 *   Express Checkout Element makes a group of its own, with an 'expressCheckout' field in it).
 */
export const fakeStripe = ({ withFocus = true, wallet } = {}) => {
  const created = [];
  const groups = [];
  const elements = jest.fn(groupOptions => {
    const group = {
      options: groupOptions ? { ...groupOptions } : undefined,
      update: jest.fn(changed => {
        group.options = { ...group.options, ...changed };
      }),
      // What Stripe answers when it is asked to check what the buyer entered: no "error"
      submit: jest.fn(() => Promise.resolve({})),
    };
    group.create = jest.fn((type, options) => {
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
      // Stripe's own short name for addEventListener
      element.on = element.addEventListener;
      element.group = group;
      created.push(element);
      return element;
    });
    groups.push(group);
    return group;
  });
  if (wallet === undefined) {
    return { elements, created, groups };
  }

  const requests = [];
  const paymentRequest = jest.fn(options => {
    const listeners = {};
    const request = {
      options: { ...options },
      canMakePayment: jest.fn(() => Promise.resolve(wallet)),
      on: jest.fn((name, fn) => {
        listeners[name] = [...(listeners[name] || []), fn];
      }),
      off: jest.fn((name, fn) => {
        listeners[name] = (listeners[name] || []).filter(listener => listener !== fn);
      }),
      update: jest.fn(changed => {
        request.options = { ...request.options, ...changed };
      }),
      show: jest.fn(),
      // What Stripe would tell the page
      report: (name, event) => (listeners[name] || []).forEach(fn => fn(event)),
      listenerCount: name => (listeners[name] || []).length,
    };
    requests.push(request);
    return request;
  });
  return { elements, created, groups, paymentRequest, requests };
};
