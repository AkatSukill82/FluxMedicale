import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CheckCircle, Clock, QrCode, Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

/**
 * QR code de virement SEPA (norme EPC069-12), à scanner avec une application
 * bancaire. Ce n'est pas un paiement Payconiq : aucun prestataire ne confirme
 * l'encaissement, le médecin vérifie son compte. Le nom du composant est
 * conservé parce que d'autres écrans l'importent.
 *
 * Props:
 *  - amount: amount in cents
 *  - patientName: string
 *  - invoiceRef: string (invoice reference for structured communication)
 *  - doctorIBAN: string (doctor's IBAN)
 *  - doctorName: string (beneficiary name)
 *  - onPaymentConfirmed: callback when doctor confirms payment received
 */

// Generate EPC QR code data string
function generateEPCQRData({ iban, beneficiary, amount, reference }) {
  // EPC069-12 standard for SEPA Credit Transfer QR
  const amountEur = (amount / 100).toFixed(2);
  const lines = [
    'BCD',                    // Service Tag
    '002',                    // Version
    '1',                      // Character set (UTF-8)
    'SCT',                    // Identification (SEPA Credit Transfer)
    '',                       // BIC (optional)
    (beneficiary || '').slice(0, 70), // Beneficiary name (max 70 chars)
    (iban || '').replace(/\s/g, ''),  // IBAN, sans espaces
    `EUR${amountEur}`,        // Amount
    '',                       // Purpose code
    // La zone structurée n'accepte que des références ISO 11649 (« RF… »). La
    // communication belge va dans la zone libre, et l'une exclut l'autre. Le nom
    // du patient n'y figure pas : il apparaîtrait sur les extraits de compte.
    '',                       // Structured reference (ISO 11649)
    (reference || '').slice(0, 140), // Unstructured text (+++xxx/xxxx/xxxxx+++)
    '',                       // Information
  ];
  return lines.join('\n');
}

// Generate structured Belgian communication (+++xxx/xxxx/xxxxx+++)
export function generateStructuredComm(invoiceRef) {
  // Use invoice ref to create a modulo-97 check
  const numStr = (invoiceRef || '').replace(/\D/g, '').slice(0, 10).padStart(10, '0');
  const num = parseInt(numStr, 10);
  const check = num % 97 || 97;
  const formatted = `${numStr.slice(0, 3)}/${numStr.slice(3, 7)}/${numStr.slice(7)}${check.toString().padStart(2, '0')}`;
  return `+++${formatted}+++`;
}

/**
 * QR code de paiement, rendu localement.
 *
 * Le rendu passait auparavant par api.qrserver.com : le nom du patient, le
 * montant, la référence de facture et l'IBAN du médecin étaient transmis dans
 * l'URL à un service tiers, à chaque affichage d'une demande de paiement.
 */
function QRCodeSVG({ data, size = 200 }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(data, { width: size, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setDataUrl(url); })
      .catch(() => { if (!cancelled) setDataUrl(''); });
    return () => { cancelled = true; };
  }, [data, size]);

  if (!dataUrl) {
    return (
      <div
        className="rounded-lg bg-slate-100 flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <QrCode className="w-10 h-10 text-slate-400" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="QR Code de paiement"
      width={size}
      height={size}
      className="rounded-lg"
    />
  );
}

export default function PayconiqQR({ 
  amount, 
  patientName, 
  invoiceRef, 
  doctorIBAN, 
  doctorName,
  onPaymentConfirmed 
}) {
  const [paymentStatus, setPaymentStatus] = useState('pending'); // pending, confirmed
  const [iban, setIban] = useState(doctorIBAN || '');
  const [showIbanInput, setShowIbanInput] = useState(!doctorIBAN);

  // Référence figée : recalculée à chaque rendu, elle changerait le QR affiché.
  const [fallbackRef] = useState(() => Date.now().toString().slice(-10));
  const structuredComm = generateStructuredComm(invoiceRef || fallbackRef);

  const epcData = generateEPCQRData({
    iban: iban,
    beneficiary: doctorName || 'Dr.',
    amount: amount,
    reference: structuredComm
  });

  const formatAmount = (cents) => {
    if (!cents && cents !== 0) return '0,00 €';
    return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
  };

  const copyComm = async () => {
    try {
      await navigator.clipboard.writeText(structuredComm);
      toast.success('Communication copiée');
    } catch {
      toast.error('Copie impossible : sélectionnez le texte manuellement');
    }
  };

  const handleConfirm = () => {
    setPaymentStatus('confirmed');
    if (onPaymentConfirmed) {
      // Valeur attendue par Invoice.payment_method, qui n'a pas de « virement par QR ».
      onPaymentConfirmed({ method: 'PAYCONIQ', reference: structuredComm });
    }
    toast.success('Paiement noté comme reçu');
  };

  if (paymentStatus === 'confirmed') {
    return (
      <Card className="p-5 bg-green-50 border-green-200 text-center">
        <CheckCircle className="w-12 h-12 text-green-600 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-green-900">Noté comme reçu</h3>
        <p className="text-green-700 text-sm">{formatAmount(amount)} par virement (code QR)</p>
        <p className="text-xs text-green-600 mt-1 font-mono">{structuredComm}</p>
      </Card>
    );
  }

  return (
    <Card className="p-5 border-blue-200 bg-white">
      <div className="text-center space-y-4">
        {/* Header */}
        <div className="flex items-center justify-center gap-2">
          <QrCode className="w-5 h-5 text-blue-600" />
          <h3 className="font-bold text-lg">Virement par code QR</h3>
        </div>

        {/* IBAN input if not provided */}
        {showIbanInput && (
          <div className="text-left max-w-xs mx-auto space-y-2">
            <Label className="text-sm">Votre IBAN (pour recevoir le paiement)</Label>
            <Input
              value={iban}
              onChange={(e) => setIban(e.target.value.toUpperCase())}
              placeholder="BE00 0000 0000 0000"
              className="font-mono text-center"
            />
            {iban && iban.replace(/\s/g, '').length >= 15 && (
              <Button size="sm" variant="outline" onClick={() => setShowIbanInput(false)} className="w-full">
                Confirmer IBAN
              </Button>
            )}
          </div>
        )}

        {/* QR Code */}
        {iban && !showIbanInput && (
          <>
            <div className="flex justify-center">
              <div className="bg-papier p-4 rounded-xl shadow-sm border">
                <QRCodeSVG data={epcData} size={220} />
              </div>
            </div>

            {/* Amount badge */}
            <div>
              <Badge className="bg-blue-600 text-white text-xl px-6 py-2 font-bold">
                {formatAmount(amount)}
              </Badge>
            </div>

            {/* Patient info */}
            {patientName && (
              <p className="text-sm text-slate-600">Patient: <strong>{patientName}</strong></p>
            )}

            {/* Structured communication */}
            <div className="flex items-center justify-center gap-2">
              <span className="font-mono text-sm bg-slate-100 px-3 py-1 rounded">{structuredComm}</span>
              <Button variant="ghost" size="icon" onClick={copyComm} className="h-10 w-10" aria-label="Copier la communication">
                <Copy className="w-3.5 h-3.5" />
              </Button>
            </div>

            <p className="text-sm text-slate-600">
              Le patient scanne ce code avec l'application de sa banque et valide un virement SEPA.
            </p>

            {/* Status & actions */}
            <div className="flex flex-wrap gap-3 justify-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowIbanInput(true)}
                className="gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Modifier IBAN
              </Button>
              <Button
                onClick={handleConfirm}
                className="gap-2 bg-green-600 hover:bg-green-700"
              >
                <CheckCircle className="w-4 h-4" />
                Noter comme reçu
              </Button>
            </div>

            <div className="flex items-center justify-center gap-2 text-sm text-amber-800">
              <Clock className="w-5 h-5 shrink-0" />
              FluxMed ne voit pas l'arrivée du virement : vérifiez votre compte.
            </div>
          </>
        )}
      </div>
    </Card>
  );
}