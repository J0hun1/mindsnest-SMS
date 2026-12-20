const longDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Format an ISO date ("2027-01-11") or ISO timestamp ("2027-01-11T08:00:00Z")
 * as "January 11, 2027" without local-timezone off-by-one shifts.
 */
export function formatLongDate(value: string): string {
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const parsed = dateOnlyMatch
    ? new Date(
        Date.UTC(
          Number(dateOnlyMatch[1]),
          Number(dateOnlyMatch[2]) - 1,
          Number(dateOnlyMatch[3]),
        ),
      )
    : new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return longDateFormatter.format(parsed);
}
