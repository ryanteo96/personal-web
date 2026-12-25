/** A date as exact as it is written: YYYY, YYYY-MM or YYYY-MM-DD. */
export const day = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: date.length > 4 ? 'short' : undefined,
    day: date.length > 7 ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).format(new Date(date));
