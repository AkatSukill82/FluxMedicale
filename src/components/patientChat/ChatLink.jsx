import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { messagesAddress } from '@/messages/path';

/** Lien du patient, montré une seule fois : FluxMed n'en garde que l'empreinte. */
export default function ChatLink({ code, onDone }) {
  const address = messagesAddress(window.location.origin, code);
  const [image, setImage] = useState('');
  useEffect(() => {
    QRCode.toDataURL(address, { width: 440, margin: 2, errorCorrectionLevel: 'M' }).then(setImage).catch(() => setImage(''));
  }, [address]);
  const copy = () => navigator.clipboard.writeText(address).then(() => toast.success('Lien copié'), () => toast.error("Le lien n'a pas été copié"));

  return (
    <section aria-label="Lien du patient" className="flex flex-wrap items-center gap-5 rounded-xl bg-blush-soft p-5">
      {image && <img src={image} alt="QR code du patient" className="h-44 w-44 shrink-0 rounded-lg bg-papier" />}
      <div className="min-w-0 flex-1 basis-64 space-y-3">
        <h3 className="text-lg font-semibold">Le patient scanne ce code avec son téléphone</h3>
        <p>Il entre ensuite sa date de naissance. Ce code ne s&apos;affiche qu&apos;une fois, et il est à lui seul.</p>
        <p className="text-sm text-muted-foreground">Donnez-le en personne. Copié dans un e-mail ordinaire, le lien peut être lu par d&apos;autres.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onDone}><Check /> C&apos;est fait</Button>
          <Button variant="outline" onClick={copy}><Copy /> Copier le lien</Button>
        </div>
      </div>
    </section>
  );
}
