import { FileText, Info, Printer, Send } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isSimulated } from '@/lib/integrationStatus';
import { useI18n } from '../i18n/i18nContext';

const TYPES = [
  { value: 'EATTEST', label: 'eAttest', icon: FileText, description: 'billing.eattestDescription' },
  { value: 'EFACT', label: 'eFact', icon: Send, description: 'billing.efactDescription' },
  { value: 'PAPER', labelKey: 'billing.paperAttestation', icon: Printer, description: 'billing.paperDescription' },
];

export default function BillingTypeSelector({ invoiceType, onTypeChange }) {
  const { t } = useI18n();

  return (
    <div className="space-y-3">
      <p className="text-lg font-semibold">{t('billing.billingType')}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        {TYPES.map(({ value, label, labelKey, icon: Icon, description }) => {
          const selected = invoiceType === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => onTypeChange(value)}
              className={cn(
                'rounded-2xl border-2 p-4 text-left transition-[background-color,border-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'border-primary bg-secondary' : 'border-border hover:border-primary/50',
              )}
            >
              <span className="flex items-center gap-2 text-base font-bold">
                <Icon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
                {label || t(labelKey)}
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">{t(description)}</span>
            </button>
          );
        })}
      </div>

      {isSimulated('myCareNet') && (
        <p className="flex items-start gap-2 rounded-2xl bg-orange-50 p-3 text-sm text-orange-900" role="status">
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          {t(invoiceType === 'PAPER' ? 'billing.paperNotice' : 'billing.notTransmitted')}
        </p>
      )}
    </div>
  );
}
