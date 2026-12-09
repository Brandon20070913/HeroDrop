import React from 'react';
import '@testing-library/jest-dom';

import { useIntl } from '../../../../util/reactIntl';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import messages from '../../../../translations/en.json';
import EditListingProofPanel from './EditListingProofPanel';
import { firstsTabsAfterPhotos, isProofDone, PROOF } from './firstsTabs';

const { screen, userEvent } = testingLibrary;

const images = [1, 2].map(n => ({ id: { uuid: `p${n}` }, attributes: { variants: {} } }));
const brandField = { key: 'brand', enumOptions: [{ option: 'hot-toys', label: 'Hot Toys' }] };
const listingWith = (publicData, imgs = images) => ({
  id: { uuid: 'l1' },
  attributes: { publicData },
  images: imgs,
});

const Panel = props => {
  const intl = useIntl();
  return (
    <EditListingProofPanel
      intl={intl}
      listing={listingWith({ brand: 'hot-toys' })}
      images={images}
      listingFields={[brandField]}
      updatePageTitle={() => null}
      submitButtonText="Publish listing"
      listingImageConfig={{ variantPrefix: 'listing-card' }}
      {...props}
    />
  );
};

describe('EditListingProofPanel: Sticker & Seal Check (5)', () => {
  it('asks for the close-up or "My item has no sticker" for a brand on the list', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} />, { messages });
    expect(
      screen.getByText('A close-up of the authenticity sticker or factory seal')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Add a close-up of the sticker or seal');

    await user.click(screen.getByRole('checkbox', { name: 'My item has no sticker' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { noSticker: true, imageLabels: {}, editionNumber: null, editionSize: null },
    });
  });

  it('keeps a saved close-up as the sticker photo', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(
      <Panel
        onSubmit={onSubmit}
        listing={listingWith({ brand: 'hot-toys', imageLabels: { p2: 'sticker' } })}
      />,
      { messages }
    );
    expect(screen.getByText('Change the close-up')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: {
        noSticker: false,
        imageLabels: { p2: 'sticker' },
        editionNumber: null,
        editionSize: null,
      },
    });
  });
});

describe('The Proof step', () => {
  const on = { stickerCheck: true };
  it('is there for a brand on the sticker list', () => {
    expect(firstsTabsAfterPhotos(on, listingWith({ brand: 'hot-toys' }), [brandField])).toEqual([
      PROOF,
    ]);
    expect(firstsTabsAfterPhotos(on, listingWith({ brand: 'funko' }), [brandField])).toEqual([]);
    expect(firstsTabsAfterPhotos({}, listingWith({ brand: 'hot-toys' }), [brandField])).toEqual([]);
  });

  it('is there for every listing while Edition Number Guard is on, and done without numbers', () => {
    const edition = { editionGuard: true };
    expect(firstsTabsAfterPhotos(edition, listingWith({}), [brandField])).toEqual([PROOF]);
    expect(isProofDone(listingWith({}), { firsts: edition, listingFields: [brandField] })).toBe(
      true
    );
  });

  it('is done with the close-up or "no sticker"', () => {
    const options = { firsts: on, listingFields: [brandField] };
    expect(isProofDone(listingWith({ brand: 'hot-toys' }), options)).toBe(false);
    expect(isProofDone(listingWith({ brand: 'hot-toys', noSticker: true }), options)).toBe(true);
    expect(
      isProofDone(listingWith({ brand: 'hot-toys', imageLabels: { p1: 'sticker' } }), options)
    ).toBe(true);
    // A label left on a photo that was removed doesn't count
    expect(
      isProofDone(listingWith({ brand: 'hot-toys', imageLabels: { p9: 'sticker' } }), options)
    ).toBe(false);
  });
});

describe('EditListingProofPanel: Edition Number Guard (6)', () => {
  const plain = listingWith({});

  it('saves the edition number and size as numbers', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={plain} />, { messages });
    expect(screen.queryByText('My item has no sticker')).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Edition number' }), '123');
    await user.type(screen.getByRole('textbox', { name: 'Edition size' }), '1,000');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { editionNumber: 123, editionSize: 1000 },
    });
  });

  it('blocks a number larger than the size, or one number without the other', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={plain} />, { messages });
    await user.type(screen.getByRole('textbox', { name: 'Edition number' }), '1001');
    await user.type(screen.getByRole('textbox', { name: 'Edition size' }), '1000');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The edition number can't be larger than the edition size."
    );

    await user.clear(screen.getByRole('textbox', { name: 'Edition size' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in both numbers');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears saved numbers when both boxes are emptied', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(
      <Panel onSubmit={onSubmit} listing={listingWith({ editionNumber: 5, editionSize: 50 })} />,
      { messages }
    );
    expect(screen.getByRole('textbox', { name: 'Edition number' })).toHaveValue('5');
    await user.clear(screen.getByRole('textbox', { name: 'Edition number' }));
    await user.clear(screen.getByRole('textbox', { name: 'Edition size' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: { editionNumber: null, editionSize: null },
    });
  });
});

describe('EditListingProofPanel: Receipt on File (7)', () => {
  const KEY = `receipt/${'a'.repeat(32)}.jpg`;
  const withReceipt = (privateData, metadata) => ({
    ...listingWith({}),
    attributes: { publicData: {}, privateData, metadata },
  });
  const receiptOn = {
    initialState: {
      capeswapFirsts: { switches: { receiptOnFile: true, editionGuard: false }, familyMode: false },
    },
  };
  afterEach(() => {
    delete window.fetch;
  });

  it('asks for the photo when a store or month is typed', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={listingWith({})} />, { messages, ...receiptOn });
    await user.type(screen.getByRole('textbox', { name: 'Store' }), 'Sideshow');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add a photo of the receipt');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sends a changed store and month to the server before saving the step', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    window.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, status: 'pending' }),
    }));
    const listing = withReceipt(
      { receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03' } },
      { receipt: { status: 'rejected' } }
    );
    render(<Panel onSubmit={onSubmit} listing={listing} />, { messages, ...receiptOn });
    expect(screen.getByText("We couldn't confirm this receipt.")).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Year' })).toHaveValue('2021');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Month bought' }), 'April');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));

    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({
      listingId: 'l1',
      store: 'Sideshow',
      month: 4,
      year: 2021,
    });
    expect(onSubmit).toHaveBeenCalledWith({ images, publicData: {} });
  });

  it("doesn't save the step when the server can't save the receipt", async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    window.fetch = jest.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ ok: false, error: 'failed' }),
    }));
    const listing = withReceipt(
      { receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03' } },
      {}
    );
    render(<Panel onSubmit={onSubmit} listing={listing} />, { messages, ...receiptOn });
    await user.click(screen.getByRole('button', { name: 'Take the receipt off' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({
      listingId: 'l1',
      remove: true,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent("The receipt couldn't be saved.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('leaves an unchanged receipt alone', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    window.fetch = jest.fn();
    const listing = withReceipt(
      { receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03' } },
      { receipt: { status: 'approved', store: 'Sideshow', month: '2021-03' } }
    );
    render(<Panel onSubmit={onSubmit} listing={listing} />, { messages, ...receiptOn });
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(window.fetch).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe('EditListingProofPanel: Return Fingerprint (16)', () => {
  const fp = c => `fingerprint/${c.repeat(32)}.jpg`;
  const priced = (amount, privateData = {}) => ({
    ...listingWith({}),
    attributes: { publicData: {}, privateData, price: { amount, currency: 'USD' } },
  });
  const fingerprintOn = {
    initialState: {
      capeswapFirsts: {
        switches: { returnFingerprint: true, editionGuard: false, receiptOnFile: false },
        familyMode: false,
      },
    },
  };

  it('requires the 2 close-ups from $100', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={priced(10000)} />, { messages, ...fingerprintOn });
    expect(screen.getByText('Return fingerprint')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(screen.getByRole('alert')).toHaveTextContent("they're needed for items of $100 and up");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is optional below $100, and needs both spots once one is started', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    render(<Panel onSubmit={onSubmit} listing={priced(9999)} />, { messages, ...fingerprintOn });
    expect(screen.getByText('Return fingerprint (optional)')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Spot 1' }), 'Base number');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give both spots a name and a photo');
    await user.clear(screen.getByRole('textbox', { name: 'Spot 1' }));
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({ images, publicData: {} });
  });

  it('saves renamed spots in the private data', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    const saved = [{ name: 'Base', photoKey: fp('a') }, { name: 'Boot', photoKey: fp('b') }];
    render(<Panel onSubmit={onSubmit} listing={priced(25000, { fingerprint: saved })} />, {
      messages,
      ...fingerprintOn,
    });
    expect(screen.getAllByText('Close-up added')).toHaveLength(2);
    await user.clear(screen.getByRole('textbox', { name: 'Spot 2' }));
    await user.type(screen.getByRole('textbox', { name: 'Spot 2' }), 'Left boot scuff');
    await user.click(screen.getByRole('button', { name: 'Publish listing' }));
    expect(onSubmit).toHaveBeenCalledWith({
      images,
      publicData: {},
      privateData: {
        fingerprint: [
          { name: 'Base', photoKey: fp('a') },
          { name: 'Left boot scuff', photoKey: fp('b') },
        ],
      },
    });
  });

  it('keeps the Proof step open until a $100 item has its fingerprint', () => {
    const options = { firsts: { returnFingerprint: true }, listingFields: [brandField] };
    expect(isProofDone(priced(10000), options)).toBe(false);
    expect(isProofDone(priced(9999), options)).toBe(true);
    const done = priced(10000, {
      fingerprint: [{ name: 'Base', photoKey: fp('a') }, { name: 'Boot', photoKey: fp('b') }],
    });
    expect(isProofDone(done, options)).toBe(true);
  });
});
