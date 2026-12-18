/**
 * Pre-launch fix 4: Account settings > Addresses (the address book of faster checkout).
 */
import React from 'react';
import '@testing-library/jest-dom';
import { Form as FinalForm } from 'react-final-form';

import configureStore from '../../store';
import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { addressBookOf } from '../../util/capeswapAddressBookCore';
import { changeAddressBook, checkShippingAddress } from '../../util/capeswapAddressBook';
import { setCurrentUser } from '../../ducks/user.duck';
import messages from '../../translations/en.json';

import { US_STATES } from '../../util/capeswapUsStates';
import { useIntl } from '../../util/reactIntl';
import ShippingDetails from '../CheckoutPage/ShippingDetails/ShippingDetails';

import CapeSwapAddressesPage from './CapeSwapAddressesPage';

// Saving talks to Sharetribe and the check talks to this site's server. Here both answer what
// each test needs. (The real saving is tested in util/capeswapAddressBook.test.js.)
jest.mock('../../util/capeswapAddressBook', () => ({
  changeAddressBook: jest.fn(),
  checkShippingAddress: jest.fn(),
}));

const { screen, userEvent, waitFor, within } = testingLibrary;
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

const HOME = {
  id: 'home01',
  name: 'Jamie Lee',
  phone: '',
  line1: '12 Oak Street',
  line2: '',
  postal: '94110',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
  isDefault: true,
};
const WORK = {
  id: 'work01',
  name: 'Jamie Lee',
  phone: '(555) 123-4567',
  line1: '500 Market Street',
  line2: 'Floor 3',
  postal: '94105',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
  isDefault: false,
};

const member = book => {
  const user = createCurrentUser('buyer-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...user.attributes.profile,
        firstName: 'Jamie',
        lastName: 'Lee',
        privateData: { capeswapAddressBook: book },
      },
    },
  };
};

// The stand-in for saving: the change is made to the account the page shows, like the real one
const savesToTheStore = () =>
  changeAddressBook.mockImplementation(change => (dispatch, getState) => {
    const user = getState().user.currentUser;
    const book = addressBookOf(user.attributes.profile.privateData);
    const result = change(book);
    if (result?.ok && result.book !== book) {
      dispatch(
        setCurrentUser({
          ...user,
          attributes: {
            ...user.attributes,
            profile: {
              ...user.attributes.profile,
              privateData: { capeswapAddressBook: result.book },
            },
          },
        })
      );
    }
    return Promise.resolve(result);
  });

const renderPage = ({ on = true, book = [] } = {}) => {
  const base = configureStore({}).getState();
  return render(<CapeSwapAddressesPage />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
    initialState: {
      ...base,
      auth: { ...base.auth, isAuthenticated: true },
      user: { ...base.user, currentUser: member(book) },
      capeswapBuying: { switches: { checkoutFast: on } },
    },
  });
};

const rows = () => screen.queryAllByTestId('address-row');
const notice = () => screen.getByTestId('addresses-notice');

const fillForm = async (user, { zip = '10001' } = {}) => {
  await user.clear(screen.getByLabelText('Full name'));
  await user.type(screen.getByLabelText('Full name'), 'Sam Rivera');
  await user.type(screen.getByLabelText('Street address'), '350 5th Ave');
  await user.type(screen.getByLabelText('City'), 'New York');
  await user.selectOptions(screen.getByLabelText('State'), 'NY');
  await user.type(screen.getByLabelText('ZIP code'), zip);
};

beforeEach(() => {
  changeAddressBook.mockReset();
  checkShippingAddress.mockReset();
  savesToTheStore();
  checkShippingAddress.mockImplementation(() => Promise.resolve({ checked: false }));
});

describe('Addresses page', () => {
  it('is not there while CHECKOUT_FAST is off', () => {
    renderPage({ on: false, book: [HOME] });
    expect(screen.queryByRole('heading', { name: 'Addresses' })).not.toBeInTheDocument();
    expect(screen.queryByText('12 Oak Street')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
  });

  it('says how to start when nothing is saved, with the form ready', async () => {
    const { container } = renderPage();
    expect(await screen.findByText('No saved addresses yet.')).toBeInTheDocument();
    expect(screen.getByText('0 of 5')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);
    // The member's own name is filled in; every address here is in the United States
    expect(screen.getByLabelText('Full name')).toHaveValue('Jamie Lee');
    expect(screen.getByText('United States')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save address' })).toBeEnabled();
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('has its own "Addresses" tab in Account settings', async () => {
    renderPage({ book: [HOME] });
    await waitFor(() => expect(rows()).toHaveLength(1));
    const tab = document.getElementById('CapeSwapAddressesPageTab');
    expect(tab).not.toBeNull();
    expect(within(tab).getByRole('link', { name: 'Addresses' })).toHaveAttribute(
      'href',
      '/account/addresses'
    );
  });

  it('lists the saved addresses and marks the default', async () => {
    renderPage({ book: [HOME, WORK] });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
    expect(within(rows()[0]).getByText('12 Oak Street')).toBeInTheDocument();
    expect(within(rows()[0]).getByText('San Francisco, CA 94110')).toBeInTheDocument();
    expect(within(rows()[0]).getByText('Default')).toBeInTheDocument();
    // The default has no "Make default"; the other one does, and says which address it is for
    expect(within(rows()[0]).queryByRole('button', { name: /Make/ })).not.toBeInTheDocument();
    expect(within(rows()[1]).getByText('500 Market Street, Floor 3')).toBeInTheDocument();
    expect(within(rows()[1]).getByText('(555) 123-4567')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Make Jamie Lee, 500 Market Street the default address',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Checkout starts with your default address. You can pick another one there.')
    ).toBeInTheDocument();
  });

  it('makes another address the default', async () => {
    const user = userEvent.setup();
    renderPage({ book: [HOME, WORK] });
    await user.click(
      await screen.findByRole('button', {
        name: 'Make Jamie Lee, 500 Market Street the default address',
      })
    );
    await waitFor(() => expect(notice()).toHaveTextContent('Default address changed.'));
    expect(within(rows()[1]).getByText('Default')).toBeInTheDocument();
    expect(within(rows()[0]).queryByText('Default')).not.toBeInTheDocument();
    await waitFor(() => expect(notice()).toHaveFocus());
  });

  it('asks before it removes an address, and "Keep it" keeps it', async () => {
    const user = userEvent.setup();
    renderPage({ book: [HOME, WORK] });
    await user.click(
      await screen.findByRole('button', {
        name: 'Remove the address Jamie Lee, 500 Market Street',
      })
    );
    const ask = screen.getByRole('group', { name: 'Remove this address?' });
    // The keyboard is on the answer
    expect(within(ask).getByRole('button', { name: 'Yes, remove' })).toHaveFocus();
    expect(changeAddressBook).not.toHaveBeenCalled();

    await user.click(within(ask).getByRole('button', { name: 'Keep it' }));
    expect(rows()).toHaveLength(2);
    expect(changeAddressBook).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Remove the address Jamie Lee, 500 Market Street' })
    ).toHaveFocus();
  });

  it('removes an address, and the next one becomes the default', async () => {
    const user = userEvent.setup();
    renderPage({ book: [HOME, WORK] });
    await user.click(
      await screen.findByRole('button', { name: 'Remove the address Jamie Lee, 12 Oak Street' })
    );
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(notice()).toHaveTextContent('Address removed.');
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
    expect(within(rows()[0]).getByText('500 Market Street, Floor 3')).toBeInTheDocument();
    expect(within(rows()[0]).getByText('Default')).toBeInTheDocument();
  });

  it('keeps the address and says so when a change could not be saved', async () => {
    const user = userEvent.setup();
    changeAddressBook.mockImplementation(() => () =>
      Promise.resolve({ ok: false, reason: 'save' })
    );
    renderPage({ book: [HOME, WORK] });
    await user.click(
      await screen.findByRole('button', { name: 'Remove the address Jamie Lee, 12 Oak Street' })
    );
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(
      await screen.findByText("We couldn't save that change. Check your connection and try again.")
    ).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(notice()).toBeEmptyDOMElement();
  });

  it('adds an address: it joins the list and the form is empty again', async () => {
    const user = userEvent.setup();
    renderPage({ book: [HOME] });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await fillForm(user);
    await user.type(screen.getByLabelText('Phone number (optional)'), '555 000 1111');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(notice()).toHaveTextContent('Address saved.');
    await waitFor(() => expect(notice()).toHaveFocus());
    expect(within(rows()[1]).getByText('Sam Rivera')).toBeInTheDocument();
    expect(within(rows()[1]).getByText('New York, NY 10001')).toBeInTheDocument();
    expect(within(rows()[1]).getByText('555 000 1111')).toBeInTheDocument();
    // The first address stays the default
    expect(within(rows()[0]).getByText('Default')).toBeInTheDocument();
    expect(screen.getByLabelText('Street address')).toHaveValue('');
    // The check was asked about a United States address
    expect(checkShippingAddress.mock.calls[0][0]).toEqual(
      expect.objectContaining({ line1: '350 5th Ave', state: 'NY', postal: '10001', country: 'US' })
    );
  });

  it('makes the first address the default', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(rows()[0]).getByText('Default')).toBeInTheDocument();
    expect(screen.queryByText('No saved addresses yet.')).not.toBeInTheDocument();
  });

  it('says which parts are missing, and saves nothing', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await user.clear(screen.getByLabelText('Full name'));
    await user.type(screen.getByLabelText('ZIP code'), '12');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(
      await screen.findByText('Enter the name of the person who gets the package.')
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the street address.')).toBeInTheDocument();
    expect(screen.getByText('Enter the city.')).toBeInTheDocument();
    expect(screen.getByText('Choose a state.')).toBeInTheDocument();
    expect(screen.getByText('Enter a 5-digit ZIP code.')).toBeInTheDocument();
    expect(checkShippingAddress).not.toHaveBeenCalled();
    expect(changeAddressBook).not.toHaveBeenCalled();
  });

  it('takes a ZIP code with the four extra digits', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await fillForm(user, { zip: '10001-1234' });
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(rows()[0]).getByText('New York, NY 10001-1234')).toBeInTheDocument();
  });

  describe('when the carrier writes the address differently', () => {
    beforeEach(() => {
      checkShippingAddress.mockImplementation(() =>
        Promise.resolve({
          checked: true,
          valid: true,
          suggestion: {
            line1: '350 5TH AVE',
            line2: '',
            city: 'NEW YORK',
            state: 'NY',
            postal: '10118',
          },
        })
      );
    });

    it('asks which one to save, and saves the carrier’s on "Use this address"', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('No saved addresses yet.');
      await fillForm(user);
      await user.click(screen.getByRole('button', { name: 'Save address' }));

      const box = await screen.findByRole('group', { name: 'Did you mean this address?' });
      await waitFor(() => expect(box).toHaveFocus());
      expect(within(box).getByText('NEW YORK, NY 10118')).toBeInTheDocument();
      // Nothing is saved until the member picks
      expect(changeAddressBook).not.toHaveBeenCalled();

      await user.click(within(box).getByRole('button', { name: 'Use this address' }));
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(within(rows()[0]).getByText('Sam Rivera')).toBeInTheDocument();
      expect(within(rows()[0]).getByText('NEW YORK, NY 10118')).toBeInTheDocument();
      expect(screen.getByTestId('address-check')).not.toBeVisible();
    });

    it('saves what was typed on "Keep what I typed"', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('No saved addresses yet.');
      await fillForm(user);
      await user.click(screen.getByRole('button', { name: 'Save address' }));
      const box = await screen.findByRole('group', { name: 'Did you mean this address?' });
      await user.click(within(box).getByRole('button', { name: 'Keep what I typed' }));
      await waitFor(() => expect(rows()).toHaveLength(1));
      expect(within(rows()[0]).getByText('New York, NY 10001')).toBeInTheDocument();
    });
  });

  it('says when the carrier does not know the address, and can still save it', async () => {
    const user = userEvent.setup();
    checkShippingAddress.mockImplementation(() => Promise.resolve({ checked: true, valid: false }));
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    const box = await screen.findByRole('group', { name: "We couldn't find this address." });
    expect(changeAddressBook).not.toHaveBeenCalled();
    // What was typed is still in the form, to fix
    expect(screen.getByLabelText('Street address')).toHaveValue('350 5th Ave');

    await user.click(within(box).getByRole('button', { name: 'Save it the way I typed it' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(notice()).toHaveTextContent('Address saved.');
  });

  it('saves without a check when the check cannot be reached', async () => {
    const user = userEvent.setup();
    checkShippingAddress.mockImplementation(() => Promise.reject(new Error('offline')));
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it('does not save the same address twice', async () => {
    const user = userEvent.setup();
    renderPage({
      book: [
        {
          ...HOME,
          name: 'Sam Rivera',
          line1: '350 5th Ave',
          city: 'New York',
          state: 'NY',
          postal: '10001',
        },
      ],
    });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    await waitFor(() => expect(notice()).toHaveTextContent('That address is already saved.'));
    expect(rows()).toHaveLength(1);
  });

  it('keeps what was typed and says so when the new address could not be saved', async () => {
    const user = userEvent.setup();
    changeAddressBook.mockImplementation(() => () =>
      Promise.resolve({ ok: false, reason: 'save' })
    );
    renderPage();
    await screen.findByText('No saved addresses yet.');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save address' }));
    expect(
      await screen.findByText("We couldn't save that change. Check your connection and try again.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Street address')).toHaveValue('350 5th Ave');
    expect(rows()).toHaveLength(0);
  });

  // CapeSwap: checkout's shipping address and this page say the same things, and pick the
  // state from the same list
  it('has the labels and the list of states of the checkout address', async () => {
    renderPage();
    await screen.findByText('No saved addresses yet.');
    const page = screen.getByLabelText('Full name').closest('form');

    const CheckoutFields = () => {
      const intl = useIntl();
      return (
        <FinalForm
          onSubmit={() => {}}
          render={({ form }) => (
            <ShippingDetails intl={intl} formApi={form} fieldId="checkout" locale="en" />
          )}
        />
      );
    };
    const { container: checkout } = render(<CheckoutFields />, { messages });

    const labelsOf = container =>
      Array.from(container.querySelectorAll('label'))
        .map(label => label.textContent)
        .sort();
    const pageLabels = labelsOf(page);
    const checkoutLabels = labelsOf(checkout);
    expect(pageLabels).toEqual(
      [
        'Full name',
        'Street address',
        'Apt, suite or unit (optional)',
        'City',
        'State',
        'ZIP code',
        'Phone number (optional)',
      ].sort()
    );
    // Checkout has every one of them, and a Country dropdown (this page only says "United
    // States")
    expect(checkoutLabels).toEqual([...pageLabels, 'Country'].sort());
    expect(checkoutLabels.join(' ')).not.toMatch(/Postal code|optional\b(?!\))|•/);

    const statesOf = select => Array.from(select.options).map(o => [o.value, o.textContent]);
    const pageState = page.querySelector('select[name="state"]');
    const checkoutState = checkout.querySelector('select[name="recipientState"]');
    expect(statesOf(pageState)).toEqual(statesOf(checkoutState));
    expect(statesOf(pageState).slice(1)).toEqual(US_STATES.map(s => [s.code, s.name]));
    expect(pageState).toHaveAttribute('autocomplete', 'shipping address-level1');
    expect(checkoutState).toHaveAttribute('autocomplete', 'shipping address-level1');
  });

  it('has no form once 5 addresses are saved, and says why', async () => {
    const book = [1, 2, 3, 4, 5].map(n => ({
      ...WORK,
      id: `addr0${n}`,
      line1: `${n} Pine Street`,
      isDefault: n === 1,
    }));
    renderPage({ book });
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(screen.getByText('5 of 5')).toBeInTheDocument();
    expect(screen.getByTestId('addresses-full')).toHaveTextContent(
      'You have 5 saved addresses. Remove one to save a new one.'
    );
    expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
  });
});
