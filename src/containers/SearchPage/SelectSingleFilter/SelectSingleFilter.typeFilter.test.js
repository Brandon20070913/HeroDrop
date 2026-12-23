import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import { typeFilterOf } from '../../../util/capeswapSearchFilters';
import SelectSingleFilter from './SelectSingleFilter';

const { screen, userEvent, within } = testingLibrary;

const PARAMS = ['pub_categoryLevel1', 'pub_categoryLevel2'];
const EMPTY = { pub_categoryLevel1: null, pub_categoryLevel2: null };
const comicFormat = {
  ofOption: 'comics',
  queryParamName: 'pub_comicFormat',
  label: 'Format',
  options: [{ option: 'single', label: 'Single issue' }, { option: 'omnibus', label: 'Omnibus' }],
  schemaType: 'enum',
};

const renderFilter = (props = {}) => {
  const onSubmit = jest.fn();
  render(
    <SelectSingleFilter
      id="test"
      name="categoryLevel"
      label="Category"
      queryParamNames={PARAMS}
      initialValues={{ pub_categoryLevel1: 'comics' }}
      isNestedEnum
      options={[{ option: 'comics', label: 'Comics' }, { option: 'statues', label: 'Statues' }]}
      getAriaLabel={label => label}
      onSubmit={onSubmit}
      typeFilter={comicFormat}
      {...props}
    />,
    { messages }
  );
  return onSubmit;
};

describe('the type filter under its category', () => {
  it('shows inside the picked category’s own row, and nowhere else', () => {
    renderFilter();
    const group = screen.getByRole('group', { name: 'Format' });
    expect(group.closest('li')).toHaveTextContent('Comics');
    expect(group.closest('li')).not.toHaveTextContent('Statues');
    expect(within(group).getAllByRole('checkbox')).toHaveLength(2);
    // One form: a form inside a form is broken HTML
    expect(document.querySelectorAll('form form')).toHaveLength(0);
  });

  it('keeps the category and adds the type to the address', async () => {
    const user = userEvent.setup();
    const onSubmit = renderFilter();
    await user.click(screen.getByRole('checkbox', { name: 'Omnibus' }));
    expect(onSubmit).toHaveBeenLastCalledWith({
      ...EMPTY,
      pub_categoryLevel1: 'comics',
      pub_comicFormat: 'omnibus',
    });
  });

  it('starts from the address, and keeps a multi-choice type’s search mode', async () => {
    const user = userEvent.setup();
    const onSubmit = renderFilter({
      typeFilter: {
        ...comicFormat,
        schemaType: 'multi-enum',
        searchMode: 'has_any',
        value: 'has_any:single',
      },
    });
    expect(screen.getByRole('checkbox', { name: 'Single issue' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Omnibus' }));
    expect(onSubmit.mock.calls.pop()[0].pub_comicFormat).toBe('has_any:single,omnibus');
  });

  it('takes the type out of the address with its category, and with "Clear"', async () => {
    const user = userEvent.setup();
    const onSubmit = renderFilter({ typeFilter: { ...comicFormat, value: 'single' } });
    await user.click(screen.getByRole('button', { name: /Statues/ }));
    expect(onSubmit).toHaveBeenLastCalledWith({
      ...EMPTY,
      pub_categoryLevel1: 'statues',
      pub_comicFormat: null,
    });
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onSubmit).toHaveBeenLastCalledWith({ ...EMPTY, pub_comicFormat: null });
  });

  it('works as before without a type filter', async () => {
    const user = userEvent.setup();
    const onSubmit = renderFilter({ typeFilter: undefined });
    expect(screen.queryByRole('group', { name: 'Format' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Statues/ }));
    expect(onSubmit).toHaveBeenLastCalledWith({ ...EMPTY, pub_categoryLevel1: 'statues' });
  });
});

describe('typeFilterOf', () => {
  const category = { key: 'categoryLevel', schemaType: 'category' };
  const format = { key: 'comicFormat', schemaType: 'enum' };
  const legoType = { key: 'legoType', schemaType: 'enum' };

  it('finds the picked category’s type filter among the filters on offer', () => {
    const offered = [category, format, legoType];
    expect(typeFilterOf({ pub_categoryLevel1: 'comics' }, offered)).toBe(format);
    expect(typeFilterOf({ pub_categoryLevel1: 'lego-sets' }, offered)).toBe(legoType);
  });

  it('is null without a category, for an unknown one, or when Console lacks the field', () => {
    expect(typeFilterOf({}, [category, format])).toBeNull();
    expect(typeFilterOf({ pub_categoryLevel1: 'toString' }, [category, format])).toBeNull();
    expect(typeFilterOf({ pub_categoryLevel1: 'statues' }, [category, format])).toBeNull();
    expect(typeFilterOf({ pub_categoryLevel1: 'comics' }, [format])).toBeNull();
  });
});
