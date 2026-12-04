import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import PromoCodeBox from './PromoCodeBox';

const { screen, fireEvent, userEvent } = testingLibrary;

const noop = () => null;
const field = () => screen.getByRole('textbox', { name: 'HeroDrop.promo.box.label' });

describe('PromoCodeBox', () => {
  it('shows a labelled field and an Apply button that waits for a code', () => {
    render(<PromoCodeBox onApply={noop} onRemove={noop} />);

    expect(field()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'HeroDrop.promo.box.apply' })).toBeDisabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('hands the typed code to onApply, by the button and by the Enter key', async () => {
    const onApply = jest.fn();
    render(<PromoCodeBox onApply={onApply} onRemove={noop} />);

    await userEvent.type(field(), 'grandopening');
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.box.apply' }));
    expect(onApply).toHaveBeenLastCalledWith('grandopening');

    fireEvent.submit(field().closest('form'));
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('fills in a code the buyer picked up earlier, but never over what they typed', async () => {
    const { rerender } = render(<PromoCodeBox onApply={noop} onRemove={noop} />);
    rerender(<PromoCodeBox onApply={noop} onRemove={noop} suggestedCode="GRANDOPENING" />);
    expect(field()).toHaveValue('GRANDOPENING');

    await userEvent.clear(field());
    await userEvent.type(field(), 'OTHER');
    rerender(<PromoCodeBox onApply={noop} onRemove={noop} suggestedCode="GRANDOPENING" />);
    expect(field()).toHaveValue('OTHER');
  });

  it('cannot be sent twice while the server is being asked', async () => {
    const onApply = jest.fn();
    render(
      <PromoCodeBox onApply={onApply} onRemove={noop} suggestedCode="GRANDOPENING" checking />
    );

    const button = screen.getByRole('button', { name: 'HeroDrop.promo.box.checking' });
    expect(button).toBeDisabled();
    fireEvent.submit(field().closest('form'));
    expect(onApply).not.toHaveBeenCalled();
  });

  it.each(['invalid', 'expired', 'used', 'pending', 'login', 'notApplicable'])(
    'shows its own message for a code that is refused as "%s"',
    reason => {
      render(
        <PromoCodeBox onApply={noop} onRemove={noop} errorReason={reason} endDate="July 31, 2027" />
      );

      expect(screen.getByRole('status')).toHaveTextContent(`HeroDrop.promo.box.error.${reason}`);
      expect(field()).toHaveAttribute('aria-invalid', 'true');
    }
  );

  it('writes the real messages for a wrong code, an expired code and a buyer who used it', () => {
    const messages = {
      'HeroDrop.promo.box.error.invalid': 'That code is not valid.',
      'HeroDrop.promo.box.error.expired': 'This code expired on {endDate}.',
      'HeroDrop.promo.box.error.used': 'This code is for first orders only.',
    };
    const box = reason => (
      <PromoCodeBox onApply={noop} onRemove={noop} errorReason={reason} endDate="July 31, 2027" />
    );
    const { rerender } = render(box('invalid'), { messages });
    expect(screen.getByRole('status')).toHaveTextContent('That code is not valid.');

    rerender(box('expired'));
    expect(screen.getByRole('status')).toHaveTextContent('This code expired on July 31, 2027.');

    rerender(box('used'));
    expect(screen.getByRole('status')).toHaveTextContent('This code is for first orders only.');
  });

  it('keeps showing the reason while the full price is being fetched again', () => {
    render(<PromoCodeBox onApply={noop} onRemove={noop} errorReason="used" notCharged checking />);
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.error.used');
  });

  it('falls back to a general message for a reason it does not know', () => {
    render(<PromoCodeBox onApply={noop} onRemove={noop} errorReason="something-new" />);
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.error.unknown');
  });

  it('adds "you have not been charged" when the code was refused while paying', () => {
    render(<PromoCodeBox onApply={noop} onRemove={noop} errorReason="used" notCharged />);

    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.error.used');
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.notCharged');
  });

  it('shows the applied code with a Remove button', async () => {
    const onRemove = jest.fn();
    render(
      <PromoCodeBox onApply={noop} onRemove={onRemove} appliedCode="GRANDOPENING" saving="$15.00" />
    );

    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.applied');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.box.remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('says what was saved, in real words', () => {
    render(
      <PromoCodeBox onApply={noop} onRemove={noop} appliedCode="GRANDOPENING" saving="$15.00" />,
      { messages: { 'HeroDrop.promo.box.applied': '{code} applied. You save {amount}.' } }
    );
    expect(screen.getByRole('status')).toHaveTextContent('GRANDOPENING applied. You save $15.00.');
  });

  it('cannot be removed from an order that is already placed', () => {
    render(
      <PromoCodeBox
        onApply={noop}
        onRemove={noop}
        appliedCode="GRANDOPENING"
        saving="$15.00"
        locked
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.applied');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
