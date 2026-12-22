import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  BankDisputeNote,
  ReturnStampCard,
  StampCompare,
  WeightAuditWarning,
} from './OrderProtectionParts';
import { boxPhotosMissing } from '../CapeSwapSealed/SealedOrderPanel';

const { screen } = testingLibrary;

// The test messages show each text's id
describe('a bank dispute on the order page', () => {
  it('tells the buyer and the seller that the order is on hold', () => {
    render(<BankDisputeNote stage="answer" isSeller />);
    expect(screen.getByText('CapeSwapProtection.order.dispute.open.seller')).toBeInTheDocument();
  });

  it('says the bank refunded a lost one, and nothing after a win', () => {
    const { rerender } = render(<BankDisputeNote stage="lost" isSeller={false} />);
    expect(screen.getByText('CapeSwapProtection.order.dispute.lost.buyer')).toBeInTheDocument();
    rerender(<BankDisputeNote stage="won" isSeller={false} />);
    expect(screen.queryByText(/CapeSwapProtection\.order\.dispute/)).not.toBeInTheDocument();
  });
});

describe('the factory stamp', () => {
  const stamp = { saved: true, open: false, url: 'https://x/after.jpg' };

  it('warns the seller and the admin about a mismatch', () => {
    render(
      <StampCompare
        stamp={{
          ...stamp,
          beforeUrl: 'https://x/before.jpg',
          result: 'mismatch',
          mismatch: true,
          beforeCode: '42S6',
          afterCode: '11R7',
        }}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'CapeSwapProtection.order.stamp.mismatch.title'
    );
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('shows the buyer that the photo is in, without a result', () => {
    render(<ReturnStampCard stamp={stamp} button={<button>add</button>} />);
    expect(screen.getByText('CapeSwapProtection.order.stamp.buyer.saved')).toBeInTheDocument();
    expect(screen.queryByText('add')).not.toBeInTheDocument();
  });

  it('asks for it while the claim is open', () => {
    render(<ReturnStampCard stamp={{ saved: false, open: true }} button={<button>add</button>} />);
    expect(screen.getByText('add')).toBeInTheDocument();
  });

  it('keeps "I\'ve shipped this order" shut until the photo is in, from the amount on', () => {
    const photo = { photoKey: 'box-photo/a.jpg' };
    const slots = ['front', 'back', 'left', 'right', 'top', 'bottom', 'seal', 'barcode'];
    const photos = slots.reduce((all, s) => ({ ...all, [s]: photo }), {});
    const order = (amount, extra = {}) => ({
      attributes: {
        processName: 'default-purchase',
        processVersion: 8,
        lastTransition: 'transition/confirm-payment',
        lineItems: [
          {
            code: 'line-item/item',
            quantity: 1,
            unitPrice: { amount, currency: 'USD' },
            lineTotal: { amount, currency: 'USD' },
            includeFor: ['customer', 'provider'],
          },
        ],
        protectedData: {},
        metadata: { capeswapBoxPhotos: { photos: { ...photos, ...extra } } },
      },
      listing: { attributes: { publicData: { box: 'sealed' } } },
    });
    const settings = { on: true, fromVersion: 8 };
    const protection = { on: { lotCode: true }, numbers: { lotCodeMinCents: 25000 } };
    const off = { on: { lotCode: false }, numbers: { lotCodeMinCents: 25000 } };
    expect(boxPhotosMissing(order(25000), settings, protection)).toBe(true);
    expect(boxPhotosMissing(order(25000, { lotCode: photo }), settings, protection)).toBe(false);
    expect(boxPhotosMissing(order(24999), settings, protection)).toBe(false);
    expect(boxPhotosMissing(order(25000), settings, off)).toBe(false);
  });
});

describe('the weight note', () => {
  it('shows both weights, and nothing without a flag', () => {
    const { rerender } = render(
      <WeightAuditWarning
        audit={{
          flag: 'WEIGHT_MISMATCH',
          outboundOz: 42,
          returnOz: 20,
          diffOz: -22,
          diffPercent: 52.4,
        }}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('CapeSwapProtection.order.weight.title');
    rerender(<WeightAuditWarning audit={{ flag: null }} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
