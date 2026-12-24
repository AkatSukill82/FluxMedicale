import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isOutdated, noteCrash } from '@/lib/errorJournal';
import { retryPages } from '@/lib/lazyPage';

/**
 * Contient une erreur de rendu à la zone concernée.
 *
 * Sans barrière, une seule valeur inattendue (une date invalide, par exemple)
 * démonte toute l'application et laisse un écran blanc, navigation comprise.
 *
 * `resetKey` : la barrière se réarme quand cette valeur change (changement de
 * page ou de dossier), pour qu'une erreur ne bloque pas la suite de la visite.
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidMount() { window.addEventListener('online', this.retryPage); }

  componentWillUnmount() { window.removeEventListener('online', this.retryPage); }

  retry = () => {
    retryPages();
    this.setState({ error: null });
  };

  /** La connexion revient : une page restée en chemin s'ouvre seule. */
  retryPage = () => { if (this.state.error && isOutdated(this.state.error)) this.retry(); };

  componentDidCatch(error, info) {
    console.error('Erreur d\'affichage:', error, info?.componentStack);
    noteCrash(error);
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.retry();
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const isMissing = isOutdated(this.state.error);
    // Hors connexion, recharger fermerait FluxMed : on attend plutôt le retour du réseau.
    const isOffline = isMissing && !navigator.onLine;
    const isUpdate = isMissing && !isOffline;
    const [title, text] = isOffline
      ? ['Pas de connexion', 'Cette page n\'est pas encore sur cet appareil. Elle s\'ouvrira seule dès que la connexion revient.']
      : isUpdate
        ? ['Cette page n\'a pas pu se charger', 'FluxMed vient peut-être d\'être mis à jour. Rechargez la page pour continuer. Les données déjà enregistrées ne sont pas touchées.']
        : ['Cet écran n\'a pas pu s\'afficher', 'Ce n\'est pas vous. Les données déjà enregistrées ne sont pas touchées. Réessayez ; si le problème revient, rechargez la page.'];

    return (
      <div role="alert" className="flex flex-col items-center justify-center text-center gap-4 min-h-[50vh] p-6">
        <AlertTriangle className="w-10 h-10 text-destructive" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground max-w-md">{text}</p>
        </div>
        <div className="flex gap-2">
          {!isUpdate && (
            <Button onClick={this.retry} className="gap-2">
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Réessayer
            </Button>
          )}
          {!isOffline && (
            <Button variant={isUpdate ? 'default' : 'outline'} onClick={() => window.location.reload()}>
              Recharger la page
            </Button>
          )}
        </div>
      </div>
    );
  }
}
