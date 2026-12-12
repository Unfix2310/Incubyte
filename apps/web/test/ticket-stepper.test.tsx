import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { TicketStepper } from '../src/components/TicketStepper.js';

function StepperHarness({ max, disabled = false }: { max: number; disabled?: boolean }) {
  const [val, setVal] = useState(1);
  return (
    <div>
      <TicketStepper value={val} max={max} disabled={disabled} onChange={setVal} />
      <span data-testid="qty">{val}</span>
    </div>
  );
}

describe('TicketStepper', () => {
  it('TicketStepper: enforces min 1 and max = seatsAvailable', async () => {
    const user = userEvent.setup();
    render(<StepperHarness max={3} />);

    const dec = screen.getByRole('button', { name: /decrease tickets/i });
    const inc = screen.getByRole('button', { name: /increase tickets/i });

    expect(dec).toBeDisabled();
    expect(inc).toBeEnabled();
    expect(screen.getByTestId('qty')).toHaveTextContent('1');

    await user.click(inc);
    expect(screen.getByTestId('qty')).toHaveTextContent('2');
    expect(dec).toBeEnabled();

    await user.click(inc);
    expect(screen.getByTestId('qty')).toHaveTextContent('3');
    expect(inc).toBeDisabled();

    await user.click(dec);
    expect(screen.getByTestId('qty')).toHaveTextContent('2');
  });

  it('TicketStepper: disables both controls when disabled or max < 1', () => {
    const { rerender } = render(
      <TicketStepper value={1} max={5} disabled onChange={() => undefined} />,
    );
    expect(screen.getByRole('button', { name: /decrease tickets/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /increase tickets/i })).toBeDisabled();

    rerender(<TicketStepper value={1} max={0} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: /decrease tickets/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /increase tickets/i })).toBeDisabled();
  });
});
