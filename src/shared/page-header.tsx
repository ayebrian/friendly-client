import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Button } from './ui/button';

export function PageHeader({
  children,
  backTo,
  backLabel = 'Back',
}: {
  children: ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  // An in-app entry before this one exists unless the page was opened directly. Going back
  // through history returns to the previous page where the user left it, including scroll.
  const canGoBack = location.key !== 'default';
  return (
    <header className="page-heading">
      {backTo && (
        <Button asChild variant="ghost" size="icon">
          <Link
            to={backTo}
            aria-label={canGoBack ? 'Back' : backLabel}
            onClick={(event) => {
              if (!canGoBack || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                return;
              event.preventDefault();
              void navigate(-1);
            }}
          >
            <ArrowLeft />
          </Link>
        </Button>
      )}
      <div className="page-heading-content">{children}</div>
    </header>
  );
}
