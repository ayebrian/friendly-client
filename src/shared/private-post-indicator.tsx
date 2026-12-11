import { Lock } from 'lucide-react';

export function PrivatePostIndicator() {
  return (
    <span
      className="private-post-indicator"
      role="img"
      aria-label="Private post"
      title="Private post"
    >
      <Lock aria-hidden="true" />
    </span>
  );
}
