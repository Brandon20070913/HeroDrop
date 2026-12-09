import { EVENTS, trackEvent, clearSentEventsForTests } from './capeswapAnalytics';

const addPlausibleScript = () => {
  const script = document.createElement('script');
  script.setAttribute('data-domain', 'capeswap.com');
  script.setAttribute('src', 'https://plausible.io/js/script.js');
  document.head.appendChild(script);
  return script;
};

afterEach(() => {
  delete window.plausible;
  clearSentEventsForTests();
  document.head.innerHTML = '';
});

describe('analytics events (fix #46)', () => {
  it('does nothing while Plausible is not set up', () => {
    trackEvent(EVENTS.addedToCart);
    expect(window.plausible).toBeUndefined();
  });

  it('queues events until the script loads, and sends only the 4 known names', () => {
    addPlausibleScript();
    trackEvent(EVENTS.listingViewed, 'listing-1');
    trackEvent(EVENTS.listingViewed, 'listing-1');
    trackEvent(EVENTS.listingViewed, 'listing-2');
    trackEvent('Something else');
    expect(window.plausible.q.map(args => [...args])).toEqual([
      ['Listing viewed'],
      ['Listing viewed'],
    ]);
  });

  it('sends with no details about the person or the item', () => {
    window.plausible = jest.fn();
    trackEvent(EVENTS.orderPlaced, 'order-1');
    trackEvent(EVENTS.checkoutStarted, 'listing-1');
    trackEvent(EVENTS.addedToCart);
    expect(window.plausible.mock.calls).toEqual([
      ['Order placed'],
      ['Checkout started'],
      ['Added to cart'],
    ]);
  });
});
