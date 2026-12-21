import { useState } from 'react';
import { Flag } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { savingsGoal } from '../utils/savingsGoal';

interface Props {
  balance: number;
  target: number;
  deadline?: string;
}

export function GoalPlan({ balance, target, deadline }: Props) {
  const { formatCurrency: money, currencyCode } = useCurrency();
  const scale = currencyCode === 'JPY' ? 1 : 100;
  const goal = savingsGoal(balance, target, deadline, scale);
  const [duration, setDuration] = useState<number>();
  const months = duration ?? (goal.deposits || 12);
  const finish = goal.monthEnd(months).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  const next = [25, 50, 75, 100].find(mark => mark > goal.percent);
  if (!(Math.round(target * scale) > 0) || !Number.isFinite(target)) return null;
  return <section className="goal-plan" aria-label="Savings goal">
    <header><h2><Flag size={17}/> Goal · {money(target)}</h2>
      <b>{goal.remaining ? money(goal.remaining) + ' to go' : 'Goal reached'}</b>
    </header>
    <div className="goal-track" role="progressbar" aria-label="Goal funded" aria-valuenow={goal.percent}>
      <div style={{width: goal.percent + '%'}}/>
      {[25, 50, 75].map(mark => <i key={mark} style={{left: mark + '%'}}/>)}
    </div>
    <p>{goal.percent}% funded {next && <> · Next milestone at {money(Math.ceil(target * scale * next / 100) / scale)} ({next}%)</>}</p>
    {goal.remaining > 0 && <>
      <div className="goal-forecast" aria-live="polite">
        <strong>{money(goal.monthly(months))} <small>/ month</small></strong>
        <span>Reach your goal by {finish}</span>
      </div>
      <input type="range" min="1" max={Math.max(36, goal.deposits)} value={months}
        aria-label="Months to reach goal" aria-valuetext={months + ' months'}
        onChange={event => setDuration(Number(event.target.value))}/>
      <div className="choice-row">
        {[3, 6, 12, 24].map(n => <button type="button" key={n} aria-pressed={months === n}
          onClick={() => setDuration(n)}>{n} months</button>)}
        {goal.deposits > 0 && <button type="button" onClick={() => setDuration(undefined)}
          aria-pressed={months === goal.deposits}>By {deadline}</button>}
      </div>
      <p>{deadline && !goal.deposits && 'The target date falls before the next month-end. '}
        Preview over {months} {months === 1 ? 'month' : 'months'}, starting this month-end. Assumes equal deposits and no withdrawals or interest.</p>
    </>}
  </section>;
}
