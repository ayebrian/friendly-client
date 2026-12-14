import * as React from 'react';
import { cn } from 'cn';
import { Slot } from 'radix-ui';

function Textarea({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<'textarea'> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : 'textarea';
  return (
    <Component
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full resize-none rounded-(--radius-control) border border-input bg-input/20 px-2 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
