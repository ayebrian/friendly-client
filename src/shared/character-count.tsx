/** Keep the form quiet until the author approaches the limit. */
export function CharacterCount({
  id,
  remaining,
  estimated = false,
}: {
  id: string;
  remaining: number;
  estimated?: boolean;
}) {
  if (remaining > 500) return null;
  const count = Math.abs(remaining).toLocaleString('en');
  return (
    <span
      id={id}
      className={`text-right text-xs tabular-nums ${remaining < 0 ? 'text-destructive' : 'text-muted-foreground'}`}
    >
      {estimated && '≈ '}
      {count} {remaining < 0 ? 'over limit' : 'left'}
    </span>
  );
}
