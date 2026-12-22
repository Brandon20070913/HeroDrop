import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import GradeRangeFilter from './GradeRangeFilter';
import SwitchFilter from '../SwitchFilter/SwitchFilter';

const { act, screen, fireEvent } = testingLibrary;
const PARAM = 'pub_gradeTimes10';

const draw = (value, limits = { min: 5, max: 100 }) => {
  const onSubmit = jest.fn();
  render(
    <GradeRangeFilter
      id="grade"
      name="grade"
      label="Grade"
      limits={limits}
      queryParamNames={[PARAM]}
      initialValues={value ? { [PARAM]: value } : {}}
      onSubmit={onSubmit}
      getAriaLabel={label => label}
    />
  );
  const box = side => screen.getByLabelText(`HeroDrop.filters.grade.${side}Label`);
  return { onSubmit, low: box('min'), high: box('max') };
};
const type = (input, value) => fireEvent.change(input, { target: { value } });
const wait = ms => act(() => jest.advanceTimersByTime(ms));

describe('GradeRangeFilter (RR-12)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the grades of the address as people write them', () => {
    const { low, high } = draw('96,98');
    expect(low).toHaveValue('9.6');
    expect(high).toHaveValue('9.8');
  });

  it('shows the whole scale without a pick, and to 100 for AFA', () => {
    expect(draw().high).toHaveValue('10');
  });

  it('searches once for a typed range, after typing stops', () => {
    const { onSubmit, low } = draw('60,98');
    type(low, '9');
    type(low, '9.');
    wait(2000);
    // "9." is not a grade yet
    expect(onSubmit).not.toHaveBeenCalled();
    type(low, '9.6');
    wait(600);
    expect(onSubmit).not.toHaveBeenCalled();
    wait(200);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ [PARAM]: '96,98' });
  });

  it('searches at once on Enter, and moves the highest grade out of the way', () => {
    const { onSubmit, low, high } = draw('50,90');
    type(low, '9.6');
    fireEvent.keyDown(low, { key: 'Enter' });
    expect(high).toHaveValue('10');
    expect(onSubmit).toHaveBeenCalledWith({ [PARAM]: '96,100' });
  });

  it('puts the end of the scale back for something that is no grade, and leaves the address', () => {
    const { onSubmit, low } = draw('96,100');
    type(low, 'mint');
    expect(low).toHaveAttribute('aria-invalid', 'true');
    fireEvent.blur(low);
    expect(low).toHaveValue('0.5');
    // The whole scale is no filter
    expect(onSubmit).toHaveBeenCalledWith({ [PARAM]: null });
  });

  it('does nothing when a box is only visited', () => {
    const { onSubmit, low } = draw('96,98');
    fireEvent.blur(low);
    wait(2000);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('SwitchFilter (RR-12)', () => {
  it.each([[undefined, 'false', 'false'], ['false', 'true', null]])(
    'with %s in the address it is checked: %s, and a click asks for %s',
    (value, checked, next) => {
      const onSubmit = jest.fn();
      render(
        <SwitchFilter
          id="offers"
          label="Accepts offers"
          onValue="false"
          queryParamNames={['pub_x']}
          initialValues={{ pub_x: value }}
          onSubmit={onSubmit}
        />
      );
      const button = screen.getByRole('switch', { name: 'Accepts offers' });
      expect(button).toHaveAttribute('aria-checked', checked);
      fireEvent.click(button);
      expect(onSubmit).toHaveBeenCalledWith({ pub_x: next });
    }
  );
});
