import { chatClosedBeforePayment } from './capeswapChatAfterPayment';

describe('chat only after purchase (user friction X3)', () => {
  it('closes the chat while an order waits for payment', () => {
    expect(chatClosedBeforePayment('pending-payment')).toBe('unpaid');
  });

  it('keeps it closed when the payment window lapsed', () => {
    expect(chatClosedBeforePayment('payment-expired')).toBe('expired');
  });

  it.each([
    'purchased',
    'delivered',
    'received',
    'disputed',
    'canceled',
    'completed',
    'reviewed',
    'inquiry',
    undefined,
    null,
  ])('leaves the chat as before in other states (%s)', state => {
    expect(chatClosedBeforePayment(state)).toBeNull();
  });
});
