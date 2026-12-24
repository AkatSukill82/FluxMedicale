import React, { useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { hasFile } from '@/lib/privateFiles';
import { cn } from '@/lib/utils';
import { useFileUrl } from './fileAddress';

/** Image d'un dossier : l'adresse signée est demandée à l'affichage, et redemandée une fois si elle a expiré. */
export default function PrivateImage({ file, alt, className }) {
  const { data: url, isError, refetch } = useFileUrl(file);
  const [failures, setFailures] = useState(0);

  if (!hasFile(file) || isError || failures > 1) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-1 bg-slate-100 p-2 text-center text-sm text-muted-foreground', className)}>
        <ImageOff className="w-8 h-8" aria-hidden="true" />
        Image indisponible
      </div>
    );
  }
  if (!url) {
    return (
      <div className={cn('flex items-center justify-center bg-slate-100', className)}>
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Chargement de l'image" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt || ''}
      className={className}
      onLoad={() => setFailures(0)}
      onError={() => {
        // Une ancienne adresse publique ne change pas : inutile de la redemander.
        setFailures((n) => (file.file_uri ? n + 1 : 2));
        if (file.file_uri) refetch();
      }}
    />
  );
}
