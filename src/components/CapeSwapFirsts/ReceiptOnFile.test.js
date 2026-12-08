import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import ReceiptOnFile, { ReceiptSellerStatus } from './ReceiptOnFile';

const listingWith = receipt => ({ id: { uuid: 'l1' }, attributes: { metadata: { receipt } } });
const on = { initialState: { capeswapFirsts: { switches: { receiptOnFile: true } } } };

describe('ReceiptOnFile (7)', () => {
  it('shows the store and month once the team approved the receipt', () => {
    const { container } = render(
      <ReceiptOnFile
        listing={listingWith({ status: 'approved', store: 'Sideshow', month: '2021-03' })}
      />,
      { messages, ...on }
    );
    expect(container.textContent).toBe('First owner · receipt on fileBought at Sideshow, Mar 2021');
  });

  it('shows nothing while waiting, after a reject, or switched off', () => {
    const { container, rerender } = render(
      <ReceiptOnFile listing={listingWith({ status: 'pending' })} />,
      { messages, ...on }
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<ReceiptOnFile listing={listingWith({ status: 'rejected' })} />);
    expect(container).toBeEmptyDOMElement();

    const off = render(
      <ReceiptOnFile
        listing={listingWith({ status: 'approved', store: 'Sideshow', month: '2021-03' })}
      />,
      { messages, initialState: { capeswapFirsts: { switches: { receiptOnFile: false } } } }
    );
    expect(off.container).toBeEmptyDOMElement();
  });

  it("tells the seller when the team couldn't confirm the receipt", () => {
    const { container, rerender } = render(
      <ReceiptSellerStatus listing={listingWith({ status: 'rejected' })} />,
      { messages, ...on }
    );
    expect(container.textContent).toBe("We couldn't confirm this receipt.");
    rerender(<ReceiptSellerStatus listing={listingWith({ status: 'pending' })} />);
    expect(container.textContent).toBe('Receipt waiting for review');
    rerender(<ReceiptSellerStatus listing={listingWith({ status: 'approved' })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
