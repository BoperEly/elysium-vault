// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Metric } from './App';

it('renders an absent value as unavailable and preserves a verified zero', () => {
  const element = render(<Metric label="Net APY" value="—" hint="Requires history" />);
  expect(element.getByText('—').textContent).toBe('—');
  expect(element.getByText('Requires history').textContent).toBe('Requires history');
  element.rerender(<Metric label="Idle balance" value="0 USDC" />);
  expect(element.getByText('0 USDC').textContent).toBe('0 USDC');
});
