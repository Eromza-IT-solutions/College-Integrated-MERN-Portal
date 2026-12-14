import { reminderStep } from '../src/jobs/notificationReminders.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-10T00:00:00Z');
const due = (days) => new Date(now.getTime() + days * DAY);

describe('fee reminder step', () => {
  test('nothing before the first step begins, nothing after the due date', () => {
    expect(reminderStep(due(5), now, [1, 2])).toBeNull();
    expect(reminderStep(due(-0.1), now, [1, 2])).toBeNull();
  });
  test('picks the most urgent step already reached', () => {
    expect(reminderStep(due(1.9), now, [1, 2])).toBe(2);
    expect(reminderStep(due(0.5), now, [2, 1])).toBe(1); // order of the config does not matter
    expect(reminderStep(due(0.5), now, [1, 2, 0.5])).toBe(0.5);
  });
  test('a late start sends only the latest step, never the earlier ones as well', () => {
    expect(reminderStep(due(0.2), now, [1, 2])).toBe(1);
  });
});
