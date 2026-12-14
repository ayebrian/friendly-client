import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from './ui/alert-dialog';

/** One guard for router/history navigation, explicit cancellation and closing the tab. */
export function useUnsavedChanges(dirty: boolean, draft?: { saved: boolean; discard: () => void }) {
  const saved = draft?.saved;
  const leaving = useRef(false);
  const [discardAction, setDiscardAction] = useState<(() => void) | null>(null);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty || saved) return;
    const unload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty, saved]);

  const leave = () => {
    leaving.current = true;
    if (blocker.state === 'blocked') blocker.proceed();
    else discardAction?.();
    setDiscardAction(null);
  };

  const stay = () => {
    setDiscardAction(null);
    if (blocker.state === 'blocked') blocker.reset();
  };
  return {
    confirmDiscard(action: () => void) {
      if (dirty) setDiscardAction(() => action);
      else action();
    },
    confirmation: (
      <AlertDialog
        open={blocker.state === 'blocked' || !!discardAction}
        onOpenChange={(open) => {
          if (!open) stay();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {saved ? 'Keep this draft?' : 'Discard unsaved changes?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {saved
                ? 'You can finish it later in this browser.'
                : 'Your changes have not been saved. Keep editing to avoid losing them.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={saved ? 'sm:flex-col-reverse' : undefined}>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                draft?.discard();
                leave();
              }}
            >
              Discard changes
            </AlertDialogAction>
            {saved && (
              <AlertDialogAction
                onClick={(event) => {
                  event.preventDefault();
                  leave();
                }}
              >
                Keep draft
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  };
}
