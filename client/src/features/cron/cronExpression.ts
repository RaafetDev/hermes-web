const dowNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const monthNames = [
  "", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
] as const;

function toIntOrNull(value: string): number | null {
  if (!/^[+-]?\\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= -2147483648 && parsed <= 2147483647 ? parsed : null;
}

function parseField(field: string, min: number, max: number): number[] {
  if (field === "*") return Array.from({ length: max - min + 1 }, (_, index) => min + index);
  if (field.includes(",")) {
    return [...new Set(field.split(",").flatMap(part => parseField(part, min, max)))].sort((a, b) => a - b);
  }
  if (field.includes("-")) {
    const parts = field.split("-");
    if (parts.length === 2) {
      const start = toIntOrNull(parts[0]!);
      const end = toIntOrNull(parts[1]!);
      if (start === null || end === null) return [];
      return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
    }
  }
  const single = toIntOrNull(field);
  return single === null ? [] : [single];
}

function formatTime(hour: number, minute: number): string {
  if (hour === 0 && minute === 0) return "midnight";
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatOrdinal(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
}

function requiredIndex<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError("Cron field index out of range");
  return value;
}

function parseSimpleShortcuts(
  minutePart: string, hourPart: string, domPart: string, monthPart: string, dowPart: string
): string | null {
  if (minutePart.startsWith("*/") && hourPart === "*" && domPart === "*" && monthPart === "*" && dowPart === "*") {
    const step = toIntOrNull(minutePart.slice(2));
    if (step !== null && step >= 1 && step <= 59 && 60 % step === 0) return `Every ${step} minutes`;
  }
  if (minutePart === "0" && hourPart.startsWith("*/") && domPart === "*" && monthPart === "*" && dowPart === "*") {
    const step = toIntOrNull(hourPart.slice(2));
    if (step !== null && step >= 1 && step <= 23 && 24 % step === 0) return `Every ${step} hours`;
  }
  if (minutePart === "0" && hourPart === "0" && domPart === "*" && monthPart === "*" && dowPart === "*") {
    return "Every day at midnight";
  }
  return null;
}

function parseDayOfMonthAndMonth(
  domPart: string, monthPart: string, dowPart: string, hours: number[], minutes: number[]
): string | null {
  if (domPart !== "*" && monthPart !== "*" && dowPart === "*") {
    const days = parseField(domPart, 1, 31);
    const months = parseField(monthPart, 1, 12);
    if (days.length === 1 && months.length === 1 && hours.length === 1 && minutes.length === 1) {
      const time = formatTime(hours[0]!, minutes[0]!);
      const month = requiredIndex(monthNames, months[0]!);
      const day = formatOrdinal(days[0]!);
      return time === "midnight" ? `On ${month} ${day} at midnight` : `On ${month} ${day} at ${time}`;
    }
  }
  if (domPart !== "*" && monthPart === "*" && dowPart === "*") {
    const days = parseField(domPart, 1, 31);
    if (days.length === 1 && hours.length === 1 && minutes.length === 1) {
      return `On the ${formatOrdinal(days[0]!)} of every month at ${formatTime(hours[0]!, minutes[0]!)}`;
    }
  }
  return null;
}

function parseDaysOfWeek(
  dowPart: string, domPart: string, monthPart: string, hours: number[], minutes: number[]
): string | null {
  if (dowPart === "*" || domPart !== "*" || monthPart !== "*") return null;
  if (hours.length !== 1 || minutes.length !== 1) return null;
  const time = formatTime(hours[0]!, minutes[0]!);
  if (dowPart.includes("-")) {
    const bounds = dowPart.split("-");
    if (bounds.length === 2) {
      const start = toIntOrNull(bounds[0]!);
      const end = toIntOrNull(bounds[1]!);
      if (start !== null && end !== null && start >= 0 && start <= 7 && end >= 0 && end <= 7) {
        return `At ${time} ${requiredIndex(dowNames, start)} through ${requiredIndex(dowNames, end)}`;
      }
    }
  }
  const days = parseField(dowPart, 0, 7);
  if (days.length === 1) return `Every ${requiredIndex(dowNames, days[0]!)} at ${time}`;
  return null;
}

function parseGeneralTime(
  domPart: string, monthPart: string, dowPart: string, hours: number[], minutes: number[]
): string | null {
  if (domPart === "*" && monthPart === "*" && dowPart === "*" && hours.length > 0 && minutes.length === 1) {
    const timeStrings = hours.map(hour => formatTime(hour, minutes[0]!));
    const description = timeStrings.length > 1
      ? `${timeStrings.slice(0, -1).join(", ")} and ${timeStrings[timeStrings.length - 1]}`
      : timeStrings[0]!;
    return `At ${description} every day`;
  }
  return null;
}

/** Direct TypeScript port of CronExpressionFormatter.kt from the pinned Android baseline. */
export function cronToHumanReadable(schedule: string): string {
  const clean = schedule.trim().replace(/\s+/g, " ");
  const parts = clean.split(" ");
  if (parts.length !== 5) return schedule;
  try {
    const [minutePart, hourPart, domPart, monthPart, dowPart] = parts as [string, string, string, string, string];
    const shortcut = parseSimpleShortcuts(minutePart, hourPart, domPart, monthPart, dowPart);
    if (shortcut !== null) return shortcut;
    const hours = parseField(hourPart, 0, 23);
    const minutes = parseField(minutePart, 0, 59);
    return parseDayOfMonthAndMonth(domPart, monthPart, dowPart, hours, minutes)
      ?? parseDaysOfWeek(dowPart, domPart, monthPart, hours, minutes)
      ?? parseGeneralTime(domPart, monthPart, dowPart, hours, minutes)
      ?? schedule;
  } catch {
    return `Raw: ${schedule}`;
  }
}
