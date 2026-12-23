import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function PageNotFound() {
  const location = useLocation();
  const pageName = decodeURIComponentSafe(location.pathname.slice(1));

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-7xl font-light text-muted-foreground/50">404</p>
        <div className="space-y-2">
          <h1 className="text-2xl font-medium">Page introuvable</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            La page «&nbsp;<span className="font-medium break-all">{pageName}</span>&nbsp;»
            n&apos;existe pas ou a été déplacée.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/">Retour au tableau de bord</Link>
        </Button>
      </div>
    </div>
  );
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
