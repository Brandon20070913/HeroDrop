import labelsCore from './capeswapLabelsCore';

const { checkShipFrom, isShipFromFieldOk, shipFromOf, SHIP_FROM_KEY } = labelsCore;

const GOOD = {
  name: 'Sam Seller',
  street1: '215 Clayton St',
  street2: '',
  city: 'San Francisco',
  state: 'ca',
  zip: '94117',
  phone: '(415) 555-0100',
};

describe('CapeSwap labels, Build 2: the Ship from address', () => {
  it('takes a US address and tidies it', () => {
    expect(checkShipFrom({ ...GOOD, city: '  San   Francisco ' })).toEqual({
      ok: true,
      address: {
        name: 'Sam Seller',
        street1: '215 Clayton St',
        street2: '',
        city: 'San Francisco',
        state: 'CA',
        zip: '94117',
        phone: '4155550100',
      },
    });
    expect(checkShipFrom({ ...GOOD, zip: '94117-1234', phone: '' }).ok).toBe(true);
    expect(checkShipFrom({ ...GOOD, phone: '+1 415 555 0100' }).address.phone).toBe('4155550100');
  });

  it('names the first field that is missing or wrong', () => {
    expect(checkShipFrom({ ...GOOD, name: 'S' })).toEqual({ ok: false, field: 'name' });
    expect(checkShipFrom({ ...GOOD, street1: '' })).toEqual({ ok: false, field: 'street1' });
    expect(checkShipFrom({ ...GOOD, city: '' })).toEqual({ ok: false, field: 'city' });
    // Outside the United States
    expect(checkShipFrom({ ...GOOD, state: 'ON' })).toEqual({ ok: false, field: 'state' });
    expect(checkShipFrom({ ...GOOD, zip: 'M5V 2T6' })).toEqual({ ok: false, field: 'zip' });
    expect(checkShipFrom({ ...GOOD, phone: '555-0100' })).toEqual({ ok: false, field: 'phone' });
    expect(checkShipFrom(null)).toEqual({ ok: false, field: 'name' });
  });

  it('checks one field at a time for the form', () => {
    expect(isShipFromFieldOk('zip', '94117')).toBe(true);
    expect(isShipFromFieldOk('zip', '9411')).toBe(false);
    expect(isShipFromFieldOk('street2', undefined)).toBe(true);
    expect(isShipFromFieldOk('state', 'PR')).toBe(true);
    expect(isShipFromFieldOk('somethingElse', 'x')).toBe(false);
  });

  it('reads the saved address from the account, or null', () => {
    const saved = { ...checkShipFrom(GOOD).address, checkedAt: '2026-12-15T10:00:00.000Z' };
    expect(shipFromOf({ [SHIP_FROM_KEY]: saved })).toEqual(saved);
    expect(shipFromOf({})).toBe(null);
    expect(shipFromOf({ [SHIP_FROM_KEY]: { name: 'x' } })).toBe(null);
    expect(shipFromOf(undefined)).toBe(null);
  });
});
