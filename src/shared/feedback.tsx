import { AlertCircle, Snowflake } from 'lucide-react';
import { cn } from './lib/utils';
import { useState, type ReactNode } from 'react';
import { Alert, AlertDescription } from './ui/alert';
import { Avatar as AvatarPrimitive, AvatarFallback, AvatarImage } from './ui/avatar';
import type { FileDescriptor } from '../domain/models';
import { useRuntime } from './runtime';
import { AVATAR_WIDTH, resizedImageUrl } from './image-variant';
import { Button } from './ui/button';
import { Skeleton } from './ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

export function ErrorNotice({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Alert className={cn('my-4 px-4', onRetry ? 'py-2' : 'py-3', className)}>
      <AlertDescription className="flex min-w-0 items-center gap-3 text-sm text-foreground">
        <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden="true" />
        <span className="min-w-0 flex-1 wrap-anywhere">{message}</span>
        {onRetry && (
          <Button type="button" variant="link" className="min-w-11 px-0 text-sm" onClick={onRetry}>
            Retry
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function Loading({ children = 'Loading…' }: { children?: ReactNode }) {
  return (
    <div className="space-y-3 py-4" role="status">
      <span className="muted text-sm">{children}</span>
      <div className="flex gap-4" aria-hidden="true">
        <Skeleton className="size-11 rounded-full shrink-0" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}

/** A resized copy through the image proxy; the direct original if the proxy fails. */
function AvatarPhoto({ original, size }: { original: string; size: keyof typeof AVATAR_WIDTH }) {
  const { imageProxyUrl } = useRuntime();
  const [direct, setDirect] = useState(false);
  const resized = direct ? null : resizedImageUrl(original, imageProxyUrl, AVATAR_WIDTH[size]);
  return (
    <AvatarImage
      key={resized ? 'resized' : 'direct'}
      src={resized?.href ?? original}
      alt=""
      width={80}
      height={80}
      crossOrigin={resized ? 'anonymous' : undefined}
      referrerPolicy={resized ? 'no-referrer' : undefined}
      onLoadingStatusChange={(status) => {
        if (status === 'error' && resized) setDirect(true);
      }}
    />
  );
}

export function Avatar({
  name,
  file,
  size = 40,
  frozen = false,
}: {
  name: string;
  file?: FileDescriptor | null;
  /** Rendered size in CSS pixels, to pick the resized copy. */
  size?: keyof typeof AVATAR_WIDTH;
  /** Shows a snowflake when the backend marks the profile inactive for over 30 days. */
  frozen?: boolean;
}) {
  const { gateway } = useRuntime();
  if (frozen) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="avatar-frozen-trigger" title="Inactive for over 30 days">
            <AvatarPrimitive className="avatar avatar-frozen" aria-hidden="true">
              <Snowflake className="avatar-frozen-icon" aria-hidden="true" />
            </AvatarPrimitive>
          </span>
        </TooltipTrigger>
        <TooltipContent>Inactive for over 30 days</TooltipContent>
      </Tooltip>
    );
  }
  const original = file && gateway.fileUrl(file);
  return (
    <AvatarPrimitive className="avatar" aria-hidden="true">
      {original && <AvatarPhoto key={original} original={original} size={size} />}
      <AvatarFallback className="text-sm font-medium">
        {name.trim().slice(0, 1).toLocaleUpperCase('en') || '?'}
      </AvatarFallback>
    </AvatarPrimitive>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
