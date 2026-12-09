import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import ReturnFingerprint from './ReturnFingerprint';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000e1';
const on = {
  messages,
  initialState: { capeswapFirsts: { switches: { returnFingerprint: true } } },
};
const photoKey = c => `return-photo/${c.repeat(32)}.jpg`;
const spots = ['Base number', 'Left boot scuff'];
const labelDue = {
  status: 'label-due',
  spots,
  buyerPhotos: [{ photoKey: photoKey('c') }, { photoKey: photoKey('d') }],
  labelDueBy: '2026-12-09T12:00:00.000Z',
};

const Part = props => (
  <ReturnFingerprint transactionId={TX} transactionRole="customer" metadata={{}} {...props} />
);

afterEach(() => {
  delete window.fetch;
});

describe('ReturnFingerprint (16) on the order page', () => {
  it("shows the buyer the spot names to photograph, never the seller's photos", async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn();
    render(<Part metadata={{ returnFingerprint: { status: 'photos-needed', spots } }} />, on);
    expect(
      screen.getByText(/Your return is approved\. Before the seller sends/)
    ).toBeInTheDocument();
    expect(screen.getByText('Base number')).toBeInTheDocument();
    expect(screen.getByText('Left boot scuff')).toBeInTheDocument();
    expect(screen.getByLabelText('Photo of Left boot scuff')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send photos' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add a photo of each spot first.');
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it("tells the seller to wait for the buyer's photos, then to send the label", () => {
    const { container, rerender } = render(
      <Part
        transactionRole="provider"
        metadata={{ returnFingerprint: { status: 'photos-needed', spots } }}
      />,
      on
    );
    expect(container.textContent).toContain(
      'the buyer photographs the spots you named (Base number and Left boot scuff)'
    );
    rerender(<Part transactionRole="provider" metadata={{ returnFingerprint: labelDue }} />);
    expect(container.textContent).toMatch(/Send them a prepaid return label by Wed, Dec 9\./);
    expect(container.textContent).toContain('They ship within 5 days of getting it.');
  });

  it('lets the seller compare both photos and answer "Not the same item"', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async url =>
      url.includes('compare-photos')
        ? {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              spots: [
                { name: 'Base number', sellerUrl: 'https://s/1', buyerUrl: 'https://s/2' },
                { name: 'Left boot scuff', sellerUrl: 'https://s/3', buyerUrl: null },
              ],
            }),
          }
        : {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              returnFingerprint: { ...labelDue, status: 'mismatch', reason: 'No scuff' },
            }),
          }
    );
    render(<Part transactionRole="provider" metadata={{ returnFingerprint: labelDue }} />, on);
    await user.click(screen.getByRole('button', { name: 'Compare the photos' }));
    expect(await screen.findByAltText('Your close-up of Base number')).toHaveAttribute(
      'src',
      'https://s/1'
    );
    expect(screen.getByAltText("The buyer's photo of Base number")).toHaveAttribute(
      'src',
      'https://s/2'
    );
    expect(screen.getByText('No photo')).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', {
        name: "If it's not the same item, what's different? (optional)",
      }),
      'No scuff'
    );
    await user.click(screen.getByRole('button', { name: 'Not the same item' }));
    await waitFor(() =>
      expect(screen.getByText(/You said it isn't the item you sent\./)).toBeInTheDocument()
    );
    const [, options] = window.fetch.mock.calls[1];
    expect(JSON.parse(options.body)).toEqual({
      transactionId: TX,
      same: false,
      reason: 'No scuff',
    });
  });

  it('tells the buyer how the return ended', () => {
    const { container, rerender } = render(
      <Part metadata={{ returnFingerprint: { ...labelDue, status: 'mismatch' } }} />,
      on
    );
    expect(container.textContent).toContain('The refund is paused while the CapeSwap team looks');
    rerender(<Part metadata={{ returnFingerprint: { ...labelDue, status: 'same' } }} />);
    expect(container.textContent).toContain("it's the same item. The refund goes ahead.");
  });

  it('is hidden without a return, and while switched off', () => {
    const { container } = render(<Part />, on);
    expect(container).toBeEmptyDOMElement();
    const off = render(<Part metadata={{ returnFingerprint: labelDue }} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { returnFingerprint: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
