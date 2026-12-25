import { niceStep } from './bar-chart';
import { groupByWeek } from './dashboard';

it('sums days into weeks that end on the last day and keeps the total', () => {
  const days = Array.from({ length: 16 }, (_, i) => ({
    label: `2026-01-${String(i + 1).padStart(2, '0')}`,
    orders: 1,
    units: 2,
    revenueCents: 10,
  }));
  const weeks = groupByWeek(days);
  expect(weeks.map((w) => [w.label, w.orders])).toEqual([
    ['2026-01-01', 2],
    ['2026-01-03', 7],
    ['2026-01-10', 7],
  ]);
  expect(weeks.reduce((sum, w) => sum + w.revenueCents, 0)).toBe(160);
});

it('chooses round axis steps', () => {
  expect([0, 7, 95, 1_234_567].map(niceStep)).toEqual([1, 2, 50, 500_000]);
});
