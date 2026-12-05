import { ValidationError } from './errors.js';

interface CronField {
  values: Set<number>;
  wildcard: boolean;
}

function parseField(source: string, min: number, max: number, sunday = false): CronField {
  const values = new Set<number>();
  const wildcard = source === '*' || source.startsWith('*/');
  for (const part of source.split(',')) {
    const [rangeText, stepText] = part.split('/');
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!Number.isInteger(step) || step < 1 || step > max - min + 1) {
      throw new ValidationError('Schedule cron step is out of range');
    }
    let from = min;
    let to = max;
    if (rangeText !== '*') {
      const range = rangeText!.match(/^(\d+)(?:-(\d+))?$/);
      if (!range) throw new ValidationError('Use a valid five-field numeric cron expression in UTC');
      from = Number(range[1]);
      to = range[2] ? Number(range[2]) : stepText === undefined ? from : max;
    }
    if (from < min || to > max || from > to) {
      throw new ValidationError('Schedule cron field is out of range');
    }
    for (let value = from; value <= to; value += step) {
      values.add(sunday && value === 7 ? 0 : value);
    }
  }
  if (values.size === 0) throw new ValidationError('Schedule cron field cannot be empty');
  return { values, wildcard };
}

export function nextCronAt(expression: string, from = new Date()): Date {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw new ValidationError('Schedule requires a five-field UTC cron expression');
  const [minuteField, hourField, dayField, monthField, weekdayField] = fields;
  const minute = parseField(minuteField!, 0, 59);
  const hour = parseField(hourField!, 0, 23);
  const day = parseField(dayField!, 1, 31);
  const month = parseField(monthField!, 1, 12);
  const weekday = parseField(weekdayField!, 0, 7, true);

  const candidate = new Date(from);
  candidate.setUTCSeconds(0, 0);
  candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  const maxMinutes = 366 * 24 * 60;
  for (let index = 0; index < maxMinutes; index += 1) {
    const domMatch = day.values.has(candidate.getUTCDate());
    const dow = candidate.getUTCDay();
    const dowMatch = weekday.values.has(dow);
    const calendarDayMatches = day.wildcard || weekday.wildcard ? domMatch && dowMatch : domMatch || dowMatch;
    if (
      minute.values.has(candidate.getUTCMinutes()) &&
      hour.values.has(candidate.getUTCHours()) &&
      calendarDayMatches &&
      month.values.has(candidate.getUTCMonth() + 1)
    ) return candidate;
    candidate.setUTCMinutes(candidate.getUTCMinutes() + 1);
  }
  throw new ValidationError('Schedule cron expression has no occurrence within one year');
}
