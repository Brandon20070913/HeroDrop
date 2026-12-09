import { carrierOf, findTrackingNumbers } from './capeswapTracking';

describe('carrierOf (fix #26)', () => {
  it('tells the carrier from the number', () => {
    expect(carrierOf('1Z999AA10123456784')).toBe('ups');
    expect(carrierOf('1z999aa10123456784')).toBe('ups');
    expect(carrierOf('9400111899223197428490')).toBe('usps');
    expect(carrierOf('92055901755477000000000')).toBe(null); // 23 digits: too long
    expect(carrierOf('EA123456789US')).toBe('usps');
    expect(carrierOf('123456789012')).toBe('fedex');
    expect(carrierOf('123456789012345')).toBe('fedex');
    expect(carrierOf('9612019012345678901234')).toBe('fedex');
    expect(carrierOf('1234567890')).toBe(null);
    expect(carrierOf('1234567890', { dhlMentioned: true })).toBe('dhl');
  });
});

describe('findTrackingNumbers (fix #26)', () => {
  it('finds numbers written plain or in groups, with their tracking pages', () => {
    const text =
      'Shipped today! USPS 9400 1118 9922 3197 4284 90, and the stand went UPS 1Z999AA10123456784.';
    const found = findTrackingNumbers(text);
    expect(found.map(f => [f.carrier, f.number])).toEqual([
      ['usps', '9400111899223197428490'],
      ['ups', '1Z999AA10123456784'],
    ]);
    expect(text.slice(found[0].start, found[0].end)).toBe('9400 1118 9922 3197 4284 90');
    expect(found[0].url).toBe(
      'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400111899223197428490'
    );
    expect(found[1].url).toBe('https://www.ups.com/track?tracknum=1Z999AA10123456784');
  });

  it('links a 10-digit number to DHL only when the message says DHL', () => {
    expect(findTrackingNumbers('Call me at 5551234567')).toEqual([]);
    const found = findTrackingNumbers('Sent with DHL Express: 1234567890');
    expect(found.map(f => f.carrier)).toEqual(['dhl']);
  });

  it('leaves prices, dates, ZIP codes and phone numbers alone', () => {
    expect(
      findTrackingNumbers('It was $1,250.00 on 12/08/2026, ZIP 90210, phone (555) 123-4567.')
    ).toEqual([]);
    expect(findTrackingNumbers('')).toEqual([]);
    expect(findTrackingNumbers(null)).toEqual([]);
  });
});
