import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, PenLine, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { recordAudit } from '@/lib/auditLog';
import { acceptOf, LOGOS } from '@/lib/fileCheck';
import { readSignature, saveSignature } from '@/lib/paperPictures';
import { doctorLines, paperName } from '@/lib/paperTones';
import { plainError } from '@/lib/plainError';
import { uploadLogo, uploadPrivateFile } from '@/lib/privateFiles';
import { doneWithUndo } from '@/lib/undo';
import PrivateImage from '../documents/PrivateImage';
import { logoFile, signatureFromPicture } from './paperImages';
import SignatureDialog from './SignatureDialog';

/** Une image et ses boutons. Le fichier choisi est préparé puis enregistré tout de suite. */
function PictureRow({ label, hint, isSet, isBusy, children, onPick, onRemove }) {
  const input = useRef(null);
  return (
    <div role="group" aria-label={label} className="space-y-2.5 [&+&]:border-t [&+&]:pt-5">
      <div>
        <p className="font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {children}
        <input
          ref={input} type="file" accept={acceptOf(LOGOS)} className="hidden" tabIndex={-1} aria-label={`${label} : image`}
          onChange={(event) => { const [file] = event.target.files; event.target.value = ''; if (file) onPick(file); }}
        />
        <Button type="button" variant="outline" disabled={isBusy} onClick={() => input.current.click()}>
          {isBusy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {isSet ? "Changer l'image" : 'Ajouter une image'}
        </Button>
        {isSet && <Button type="button" variant="ghost" disabled={isBusy} onClick={onRemove}><Trash2 /> Retirer</Button>}
      </div>
    </div>
  );
}

/**
 * Le logo et la signature des papiers d'un médecin, avec un aperçu de la feuille.
 *
 * @param {object} user  compte enregistré
 * @param {object} shown  le même, avec ce qui est en train d'être corrigé à côté
 */
export default function PaperSettings({ user, shown, onChanged }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(null);
  const [isSigning, setIsSigning] = useState(false);
  const { data: signature = '', isError } = useQuery({ queryKey: ['mySignature', user.id], queryFn: () => readSignature(user) });

  const refresh = async () => {
    queryClient.invalidateQueries({ queryKey: ['mySignature'] });
    queryClient.invalidateQueries({ queryKey: ['paperPictures'] });
    queryClient.invalidateQueries({ queryKey: ['prescriptionTemplate'] });
    queryClient.invalidateQueries({ queryKey: ['currentUser'] });
    await onChanged();
  };
  const write = {
    logo: (value) => base44.auth.updateMe({ logo_papiers: value }),
    signature: (value) => saveSignature(user, value),
  };
  const keep = async (kind, value, details) => {
    await write[kind](value);
    recordAudit({ action: 'PROFILE_UPDATE', target_entity: 'User', target_id: user.id, details });
    await refresh();
  };
  const pick = (kind, prepare) => async (file) => {
    setBusy(kind);
    try {
      await keep(kind, await prepare(file), kind === 'logo' ? 'Logo des papiers changé' : 'Signature des papiers changée');
      toast.success(kind === 'logo' ? 'Logo enregistré' : 'Signature enregistrée');
    } catch (error) {
      toast.error("L'image n'a pas été enregistrée", { description: plainError(error) });
    } finally {
      setBusy(null);
    }
  };
  const remove = async (kind, before) => {
    setBusy(kind);
    try {
      await keep(kind, '', kind === 'logo' ? 'Logo des papiers retiré' : 'Signature des papiers retirée');
      doneWithUndo(kind === 'logo' ? 'Logo retiré' : 'Signature retirée', () => keep(kind, before, 'Image des papiers remise'));
    } catch (error) {
      toast.error("L'image n'a pas été retirée", { description: plainError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Papiers imprimés</CardTitle>
        <CardDescription>Votre nom, votre logo et votre signature, pareils sur vos ordonnances, certificats, rapports et lettres.</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2 lg:gap-8">
        <div role="img" aria-label="Aperçu d'un papier" className="papier space-y-6 rounded-xl border bg-papier p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            {user.logo_papiers && <img src={user.logo_papiers} alt="" className="max-h-14 max-w-24 shrink-0 object-contain" />}
            <div className="min-w-0 text-sm text-muted-foreground">
              <p translate="no" className="break-words text-base font-semibold text-foreground">{paperName(shown)}</p>
              {doctorLines(shown).map(({ text, isOwn }) => <p key={text} translate={isOwn ? 'no' : undefined} className="break-words">{text}</p>)}
            </div>
          </div>
          <div className="ml-auto flex h-28 w-56 max-w-full flex-col rounded-lg border px-3 py-2">
            <p className="text-sm text-muted-foreground">Signature et cachet</p>
            <div className="min-h-0 flex-1 py-1">{signature && <PrivateImage key={signature} file={{ file_uri: signature }} alt="" className="h-full max-w-full object-contain object-left" />}</div>
            <p translate="no" className="truncate text-sm font-semibold">{paperName(shown)}</p>
          </div>
        </div>
        <div className="space-y-5">
          <PictureRow
            label="Logo" hint="En haut de chaque papier. PNG ou JPG." isSet={!!user.logo_papiers} isBusy={busy === 'logo'}
            onPick={pick('logo', async (file) => uploadLogo(await logoFile(file)))} onRemove={() => remove('logo', user.logo_papiers)}
          />
          <PictureRow
            label="Signature" isSet={!!signature} isBusy={busy === 'signature' || isError}
            hint={isError ? "Elle n'a pas pu être lue. Rechargez la page." : 'Sans elle, la place reste vide pour signer à la main. Une photo sur papier blanc suffit.'}
            onPick={pick('signature', async (file) => uploadPrivateFile(await signatureFromPicture(file)))} onRemove={() => remove('signature', signature)}
          >
            <Button type="button" disabled={!!busy || isError} onClick={() => setIsSigning(true)}><PenLine /> Signer à l&apos;écran</Button>
          </PictureRow>
        </div>
      </CardContent>
      {isSigning && (
        <SignatureDialog
          onClose={() => setIsSigning(false)}
          onSave={async (file) => {
            await keep('signature', await uploadPrivateFile(file), 'Signature des papiers changée');
            toast.success('Signature enregistrée');
          }}
        />
      )}
    </Card>
  );
}
