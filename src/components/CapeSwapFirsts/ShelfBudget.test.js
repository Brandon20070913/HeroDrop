import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchRecentOrders, saveBudget } from '../../util/capeswapShelfBudget';

import * as displayCurrency from '../../context/displayCurrencyContext';
import messages from '../../translations/en.json';
import {
  CartShelfBudget,
  OverBudgetNote,
  ShelfBudgetMeter,
  ShelfBudgetSetting,
  useOverBudgetHold,
} from './ShelfBudget';

const { screen, userEvent, waitFor } = testingLibrary;

const budgetOf = (extra = {}) => ({
  isOn: true,
  signedIn: true,
  budgetCents: 30000,
  spentCents: 12000,
  month: '2026-12',
  loading: false,
  save: jest.fn(() => Promise.resolve(true)),
  ...extra,
});

describe('Shelf Budget (11)', () => {
  it('shows the slim meter: "$180 of $300 left in December."', () => {
    render(<ShelfBudgetMeter budget={budgetOf()} />, { messages });
    const meter = screen.getByRole('meter', { name: 'Shelf budget' });
    expect(meter).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByText('$180 of $300 left in December.')).toBeInTheDocument();
  });

  it('says so when the buyer is already over', () => {
    render(<ShelfBudgetMeter budget={budgetOf({ spentCents: 32500 })} />, { messages });
    expect(screen.getByText("You're $25 over your December budget.")).toBeInTheDocument();
  });

  it('in another display currency, says "about" once', () => {
    const spy = jest
      .spyOn(displayCurrency, 'useEstimateFormatter')
      .mockImplementation(() => money => `€${(money.amount * 0.92) / 100}`);
    render(<ShelfBudgetMeter budget={budgetOf()} />, { messages });
    expect(screen.getByText('About €165.6 of €276 left in December.')).toBeInTheDocument();
    spy.mockRestore();
  });

  it('before an order that goes over: "Buy anyway" or "Not now"', async () => {
    const user = userEvent.setup();
    const onBuyAnyway = jest.fn();
    const onNotNow = jest.fn();
    render(
      <OverBudgetNote
        budget={budgetOf()}
        orderCents={22000}
        onBuyAnyway={onBuyAnyway}
        onNotNow={onNotNow}
      />,
      { messages }
    );
    expect(screen.getByText('This puts you $40 over your December budget.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buy anyway' }));
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onBuyAnyway).toHaveBeenCalledTimes(1);
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });

  it('no note when the order fits, and nothing at all while switched off or signed out', () => {
    const fits = render(
      <OverBudgetNote
        budget={budgetOf()}
        orderCents={18000}
        onBuyAnyway={jest.fn()}
        onNotNow={jest.fn()}
      />,
      { messages }
    );
    expect(fits.container).toBeEmptyDOMElement();
    for (const budget of [budgetOf({ isOn: false }), budgetOf({ signedIn: false })]) {
      const { container } = render(
        <>
          <ShelfBudgetMeter budget={budget} />
          <ShelfBudgetSetting budget={budget} idPrefix="t" />
          <CartShelfBudget budget={budget} />
        </>,
        { messages }
      );
      expect(container).toBeEmptyDOMElement();
    }
  });

  it('saves a budget typed in dollars as cents, and checks it', async () => {
    const user = userEvent.setup();
    const budget = budgetOf({ budgetCents: null, spentCents: null });
    render(<ShelfBudgetSetting budget={budget} idPrefix="t" />, { messages });
    const field = screen.getByLabelText('Monthly budget (US dollars)');
    await user.type(field, 'lots');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount in dollars, like 300.');
    await user.clear(field);
    await user.type(field, '$1,250');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(budget.save).toHaveBeenCalledWith(125000);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
  });

  it('the cart offers to set a budget, and shows the meter with "Change" once set', async () => {
    const user = userEvent.setup();
    const none = render(<CartShelfBudget budget={budgetOf({ budgetCents: null })} />, { messages });
    await user.click(screen.getByRole('button', { name: 'Set a monthly shelf budget' }));
    expect(screen.getByLabelText('Monthly budget (US dollars)')).toBeInTheDocument();
    none.unmount();
    render(<CartShelfBudget budget={budgetOf()} />, { messages });
    expect(screen.getByText(/\$180 of \$300 left in December\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });
});

// The checkout's pay button, as the checkout page wires it
const FakeCheckout = ({ budget, orderCents, submit }) => {
  const hold = useOverBudgetHold({ budget, orderCents, enabled: true, submit });
  return (
    <>
      <button type="button" onClick={() => hold.onSubmit({ card: 'values' })}>
        Pay
      </button>
      {hold.isHeld ? (
        <OverBudgetNote
          budget={budget}
          orderCents={orderCents}
          onBuyAnyway={hold.onBuyAnyway}
          onNotNow={hold.onNotNow}
        />
      ) : null}
    </>
  );
};

describe('Shelf Budget (11) at checkout', () => {
  it('an order over the budget waits for "Buy anyway", then pays without asking again', async () => {
    const user = userEvent.setup();
    const submit = jest.fn();
    render(<FakeCheckout budget={budgetOf()} orderCents={22000} submit={submit} />, { messages });
    await user.click(screen.getByRole('button', { name: 'Pay' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/over your December budget/)).not.toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Pay' }));
    await user.click(screen.getByRole('button', { name: 'Buy anyway' }));
    expect(submit).toHaveBeenCalledWith({ card: 'values' });
    // A declined card and a second try: no second question
    await user.click(screen.getByRole('button', { name: 'Pay' }));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('an order that fits, or no budget, pays at once', async () => {
    const user = userEvent.setup();
    const submit = jest.fn();
    const fits = render(<FakeCheckout budget={budgetOf()} orderCents={18000} submit={submit} />, {
      messages,
    });
    await user.click(screen.getByRole('button', { name: 'Pay' }));
    fits.unmount();
    render(
      <FakeCheckout budget={budgetOf({ budgetCents: null })} orderCents={99900} submit={submit} />,
      { messages }
    );
    await user.click(screen.getByRole('button', { name: 'Pay' }));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  // CapeSwap Apple Pay and Google Pay (Build 2): the wallet button, as the checkout page wires it
  const FakeWalletCheckout = ({ budget, orderCents, submit, openWallet, onPress }) => {
    const hold = useOverBudgetHold({ budget, orderCents, enabled: true, submit });
    return (
      <>
        <button type="button" onClick={() => onPress(hold.holdsWallet(openWallet))}>
          Wallet
        </button>
        {hold.isHeld ? (
          <OverBudgetNote
            budget={budget}
            orderCents={orderCents}
            onBuyAnyway={hold.onBuyAnyway}
            onNotNow={hold.onNotNow}
          />
        ) : null}
      </>
    );
  };

  it('a wallet press over the budget waits for "Buy anyway", which opens the wallet', async () => {
    const user = userEvent.setup();
    const submit = jest.fn();
    const openWallet = jest.fn();
    const onPress = jest.fn();
    render(
      <FakeWalletCheckout
        budget={budgetOf()}
        orderCents={22000}
        submit={submit}
        openWallet={openWallet}
        onPress={onPress}
      />,
      { messages }
    );
    await user.click(screen.getByRole('button', { name: 'Wallet' }));
    // true: the note is shown, so the wallet stays closed
    expect(onPress).toHaveBeenLastCalledWith(true);
    expect(openWallet).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(openWallet).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Wallet' }));
    await user.click(screen.getByRole('button', { name: 'Buy anyway' }));
    expect(openWallet).toHaveBeenCalledTimes(1);
    // The card form's Pay was not pressed for the buyer
    expect(submit).not.toHaveBeenCalled();
    // The next press is not asked again
    await user.click(screen.getByRole('button', { name: 'Wallet' }));
    expect(onPress).toHaveBeenLastCalledWith(false);
  });

  it('a wallet press that fits the budget is not held', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    render(
      <FakeWalletCheckout
        budget={budgetOf()}
        orderCents={18000}
        submit={jest.fn()}
        openWallet={jest.fn()}
        onPress={onPress}
      />,
      { messages }
    );
    await user.click(screen.getByRole('button', { name: 'Wallet' }));
    expect(onPress).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText(/over your December budget/)).not.toBeInTheDocument();
  });
});

describe('Shelf Budget (11): asking Sharetribe', () => {
  it('reads only the buyer’s own orders, page by page until last month', async () => {
    const at = d => ({ attributes: { createdAt: new Date(d) } });
    const query = jest
      .fn()
      .mockResolvedValueOnce({
        data: { data: [at('2026-12-07'), at('2026-12-02')], meta: { totalPages: 3 } },
      })
      .mockResolvedValueOnce({
        data: { data: [at('2026-12-01'), at('2026-11-10')], meta: { totalPages: 3 } },
      });
    const sdk = { transactions: { query } };
    const orders = await fetchRecentOrders(new Date('2026-11-29'))(jest.fn(), jest.fn(), sdk);
    expect(orders).toHaveLength(4);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toMatchObject({ only: 'order', page: 1 });
  });

  it('saves the budget in the buyer’s private data', async () => {
    const updateProfile = jest.fn(() => Promise.resolve({}));
    const dispatch = jest.fn(() => Promise.resolve());
    const ok = await saveBudget(30000)(dispatch, jest.fn(), { currentUser: { updateProfile } });
    expect(ok).toBe(true);
    expect(updateProfile).toHaveBeenCalledWith({ privateData: { shelfBudget: 30000 } });
    const failing = { currentUser: { updateProfile: () => Promise.reject(new Error('no')) } };
    await waitFor(async () =>
      expect(await saveBudget(null)(dispatch, jest.fn(), failing)).toBe(false)
    );
  });
});
