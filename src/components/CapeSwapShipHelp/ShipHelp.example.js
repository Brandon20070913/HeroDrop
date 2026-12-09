import ShipHelp from './ShipHelp';

const listing = {
  id: { uuid: 'example-listing' },
  type: 'listing',
  attributes: {
    title: 'Statue',
    publicData: { categoryLevel1: 'statues' },
    price: { amount: 25000, currency: 'USD' },
  },
};

// The seller's order page while the order waits to ship (fix #31)
export const TimeToShip = {
  component: ShipHelp,
  props: {
    listing,
    onSendTracking: () => Promise.resolve({ payload: { uuid: 'example-message' } }),
  },
  group: 'HeroDrop',
};
