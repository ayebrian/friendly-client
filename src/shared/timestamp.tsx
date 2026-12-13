import { useEffect, useReducer } from 'react';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const absolute = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const full = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

/** Schedule only the next visible label change. Older posts need no timer. */
function labelAt(date: Date, now: number) {
  const age = now - date.getTime();
  if (age >= day || age < -minute) {
    const formatter = date.getFullYear() === new Date(now).getFullYear() ? absolute : full;
    return { label: formatter.format(date) };
  }
  if (age < minute) return { label: 'Just now', delay: minute - age };
  const unit = age < hour ? minute : hour;
  return {
    label: `${Math.floor(age / unit)} ${unit === minute ? 'min' : 'hr'} ago`,
    delay: unit - (age % unit),
  };
}

export function Timestamp({ instant }: { instant: string }) {
  const [, refresh] = useReducer((tick: number) => tick + 1, 0);
  const now = Date.now();
  const date = new Date(instant);
  const { label, delay } = labelAt(date, now);
  const deadline = delay === undefined ? undefined : now + delay;
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setTimeout(refresh, Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return (
    <time dateTime={instant} title={full.format(date)}>
      {label}
    </time>
  );
}
