import { addDays, formatMinutes, isFutureWeek, isMonday, loggableWeekDays, today, weekDays, weekStartOf, weekdayLabel } from './week';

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

  it('formats durations and dates in Asia/Ho_Chi_Minh', () => {
    expect(formatMinutes(0)).toBe('0p');
    expect(formatMinutes(45)).toBe('45p');
    expect(formatMinutes(120)).toBe('2g');
    expect(formatMinutes(150)).toBe('2g 30p');
    // 16:59Z = 23:59 +07; 17:00Z = 00:00 ngày hôm sau ở Asia/Ho_Chi_Minh.
    expect(today(new Date('2026-03-09T16:59:59Z'))).toBe('2026-03-09');
    expect(today(new Date('2026-03-09T17:00:00Z'))).toBe('2026-03-10');
    expect(today(new Date('2026-02-28T17:00:00Z'))).toBe('2026-03-01');
    expect(today(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  });

  it('filters loggable days and detects future weeks across month and year boundaries', () => {
    // Tuần hiện tại (thứ Tư 2026-03-11): chỉ tới hôm nay.
    expect(loggableWeekDays('2026-03-09', '2026-03-11')).toEqual(['2026-03-09', '2026-03-10', '2026-03-11']);
    expect(isFutureWeek('2026-03-09', '2026-03-11')).toBe(false);

    // Tuần quá khứ: đủ 7 ngày.
    expect(loggableWeekDays('2026-03-02', '2026-03-11')).toHaveLength(7);
    expect(isFutureWeek('2026-03-02', '2026-03-11')).toBe(false);

    // Tuần tương lai: không có ngày nào.
    expect(loggableWeekDays('2026-03-16', '2026-03-11')).toEqual([]);
    expect(isFutureWeek('2026-03-16', '2026-03-11')).toBe(true);

    // Qua ranh giới tháng (28/02 -> không gồm 01/03).
    expect(loggableWeekDays('2026-02-23', '2026-02-28')).toEqual([
      '2026-02-23', '2026-02-24', '2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28',
    ]);
    expect(isFutureWeek('2026-02-23', '2026-02-28')).toBe(false);
    expect(isFutureWeek('2026-03-02', '2026-02-28')).toBe(true);

    // Qua ranh giới năm (2025-12-29 .. 2026-01-04 khi hôm nay là 2026-01-01).
    expect(loggableWeekDays('2025-12-29', '2026-01-01')).toEqual([
      '2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01',
    ]);
    expect(isFutureWeek('2025-12-29', '2026-01-01')).toBe(false);
    expect(loggableWeekDays('2026-01-05', '2026-01-01')).toEqual([]);
    expect(isFutureWeek('2026-01-05', '2026-01-01')).toBe(true);
  });
});
