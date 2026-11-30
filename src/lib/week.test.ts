import { addDays, formatMinutes, isMonday, today, weekDays, weekStartOf, weekdayLabel } from './week';

describe('week math (Monday start)', () => {
  it('returns the Monday of any day in the week', () => {
    expect(weekStartOf('2026-03-09')).toBe('2026-03-09'); // thứ Hai
    expect(weekStartOf('2026-03-11')).toBe('2026-03-09'); // thứ Tư
    expect(weekStartOf('2026-03-15')).toBe('2026-03-09'); // Chủ nhật thuộc tuần trước
    expect(weekStartOf('2026-03-16')).toBe('2026-03-16');
  });

  it('crosses month and year boundaries', () => {
    expect(weekStartOf('2026-01-01')).toBe('2025-12-29');
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(addDays('2026-03-09', -7)).toBe('2026-03-02');
  });

  it('is not shifted by daylight saving changes', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
  });

  it('lists all seven days starting on Monday', () => {
    const days = weekDays('2026-03-09');
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-03-09');
    expect(days[6]).toBe('2026-03-15');
    expect(weekdayLabel(days[0])).toBe('T2');
    expect(weekdayLabel(days[6])).toBe('CN');
    expect(days.every((day, i) => (i === 0 ? isMonday(day) : !isMonday(day)))).toBe(true);
  });

  it('formats durations and local dates', () => {
    expect(formatMinutes(0)).toBe('0p');
    expect(formatMinutes(45)).toBe('45p');
    expect(formatMinutes(120)).toBe('2g');
    expect(formatMinutes(150)).toBe('2g 30p');
    expect(today(new Date(2026, 2, 9, 23, 59))).toBe('2026-03-09');
  });
});
