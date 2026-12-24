import React from 'react';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { reminderStatus } from './reminderStatus';

/** Le rappel au patient est-il parti, ou pourquoi il ne partira pas. Se tait tant que les réglages ne sont pas lus. */
export default function ReminderLine({ rdv, patients }) {
  const { features, config, isReady } = useCabinetFeatures();
  const sentences = isReady ? reminderStatus(rdv, patients.find(({ id }) => id === rdv.patient_id), {
    isEnabled: features.appointment_reminder_enabled,
    isBlocked: !!config?.appointment_reminder_blocked_at,
  }) : [];
  if (!sentences.length) return null;
  return <p className="mt-1 text-muted-foreground">{sentences.map((sentence) => <span key={sentence}>{sentence} </span>)}</p>;
}
