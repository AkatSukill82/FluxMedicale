import React, { useId } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { differenceInYears } from 'date-fns';
import { toDate } from '../prescriptions/drugSafety';

// Valeurs normales pour adultes : pas appliquées à un enfant
const NORMAL_RANGES = {
  systolic: { min: 90, max: 140, unit: 'mmHg', danger_low: 80, danger_high: 180 },
  diastolic: { min: 60, max: 90, unit: 'mmHg', danger_low: 50, danger_high: 120 },
  heart_rate: { min: 60, max: 100, unit: 'bpm', danger_low: 40, danger_high: 150 },
  temperature: { min: 36.1, max: 37.2, unit: '°C', danger_low: 35, danger_high: 39 },
  spo2: { min: 95, max: 100, unit: '%', danger_low: 90, danger_high: 101 },
  respiratory_rate: { min: 12, max: 20, unit: '/min', danger_low: 8, danger_high: 30 },
};
const FIELDS = [
  { key: 'systolic', label: 'Tension, maximum', unit: 'mmHg', placeholder: '120' },
  { key: 'diastolic', label: 'Tension, minimum', unit: 'mmHg', placeholder: '80' },
  { key: 'heart_rate', label: 'Pouls', unit: '/min', placeholder: '75' },
  { key: 'temperature', label: 'Température', unit: '°C', placeholder: '37.0', step: '0.1' },
  { key: 'spo2', label: 'Saturation', unit: '%', placeholder: '98' },
  { key: 'weight', label: 'Poids', unit: 'kg', placeholder: '70', step: '0.1' },
  { key: 'height', label: 'Taille', unit: 'cm', placeholder: '175' },
  { key: 'respiratory_rate', label: 'Respiration', unit: '/min', placeholder: '16' },
  { key: 'glycemia', label: 'Glycémie', unit: 'mg/dl', placeholder: '100' },
];
/** Repères valables à tout âge. */
const ALL_AGES = ['temperature', 'spo2'];

const statusColor = (value, field, isAdult) => {
  if (!isAdult && !ALL_AGES.includes(field)) return '';
  const range = NORMAL_RANGES[field];
  if (!range || value === '' || value === null) return '';
  
  const numValue = parseFloat(value);
  if (isNaN(numValue)) return '';
  
  if (range.danger_low && numValue < range.danger_low) return 'bg-red-100 text-red-700 border-red-300';
  if (range.danger_high && numValue > range.danger_high) return 'bg-red-100 text-red-700 border-red-300';
  if (numValue < range.min || numValue > range.max) return 'bg-orange-100 text-orange-700 border-orange-300';
  return 'bg-green-100 text-green-700 border-green-300';
};

export default function VitalSignsInput({ data, onChange, patientBirthDate }) {
  const id = useId();
  // Âge inconnu : traité comme un adulte, ce que sont la plupart des patients.
  const birthDate = toDate(patientBirthDate);
  const isAdult = !birthDate || differenceInYears(new Date(), birthDate) >= 18;
  // Les valeurs viennent du parent : un brouillon restauré s'affiche tout de suite.
  const vitals = {
    systolic: data?.systolic || '',
    diastolic: data?.diastolic || '',
    heart_rate: data?.heart_rate || '',
    temperature: data?.temperature || '',
    spo2: data?.spo2 || '',
    respiratory_rate: data?.respiratory_rate || '',
    weight: data?.weight || '',
    height: data?.height || '',
    pain_score: data?.pain_score ?? '', // vide : pas demandé, 0 : pas de douleur
    glycemia: data?.glycemia || '',
    notes: data?.notes || ''
  };

  // Calculer IMC
  const calculateBMI = () => {
    const weight = parseFloat(vitals.weight);
    const height = parseFloat(vitals.height) / 100; // cm to m
    if (weight && height) {
      return (weight / (height * height)).toFixed(1);
    }
    return null;
  };

  const getBMICategory = (bmi) => {
    if (!bmi) return null;
    const value = parseFloat(bmi);
    if (value < 18.5) return { label: 'Insuffisance', color: 'bg-blue-100 text-blue-700' };
    if (value < 25) return { label: 'Normal', color: 'bg-green-100 text-green-700' };
    if (value < 30) return { label: 'Surpoids', color: 'bg-orange-100 text-orange-700' };
    return { label: 'Obésité', color: 'bg-red-100 text-red-700' };
  };

  const handleChange = (field, value) => {
    onChange({ ...vitals, [field]: value });
  };

  const bmi = calculateBMI();
  const bmiCategory = isAdult ? getBMICategory(bmi) : null;

  // Détecter les alertes
  const alerts = [];
  if (isAdult && vitals.systolic && parseFloat(vitals.systolic) > 180) alerts.push('TA systolique très élevée');
  if (isAdult && vitals.systolic && parseFloat(vitals.systolic) < 80) alerts.push('TA systolique très basse');
  if (vitals.temperature && parseFloat(vitals.temperature) > 39) alerts.push('Fièvre élevée');
  if (vitals.spo2 && parseFloat(vitals.spo2) < 90) alerts.push('SpO2 critique');
  if (isAdult && vitals.heart_rate && parseFloat(vitals.heart_rate) > 150) alerts.push('Tachycardie sévère');
  if (isAdult && vitals.heart_rate && parseFloat(vitals.heart_rate) < 40) alerts.push('Bradycardie sévère');

  return (
    <div className="space-y-4">
      {!isAdult && (
        <p className="text-sm text-muted-foreground">
          Enfant : les repères de tension, de pouls et d&apos;IMC de l&apos;adulte ne sont pas affichés.
        </p>
      )}
      {alerts.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {alerts.join(', ')}
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 xl:grid-cols-5">
        {FIELDS.map(({ key, label, unit, placeholder, step }) => (
          <div key={key} className="min-w-0 space-y-1">
            <Label htmlFor={`${id}-${key}`}>{label}</Label>
            <div className="flex items-center gap-2">
              <Input
                id={`${id}-${key}`}
                type="number"
                inputMode="decimal"
                step={step}
                value={vitals[key]}
                onChange={(e) => handleChange(key, e.target.value)}
                placeholder={placeholder}
                className={cn('w-20 shrink-0', statusColor(vitals[key], key, isAdult))}
              />
              <span className="text-sm text-muted-foreground">{unit}</span>
            </div>
          </div>
        ))}
        {bmi && (
          <div className="space-y-1">
            <p className="text-sm font-medium">IMC</p>
            <p className="flex min-h-9 flex-wrap items-center gap-2">
              <span className="tabular text-lg font-semibold">{bmi}</span>
              {bmiCategory && <Badge className={bmiCategory.color}>{bmiCategory.label}</Badge>}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-1.5" role="group" aria-label="Score de douleur de 0 à 10">
        <p className="text-sm font-medium">
          Douleur : {vitals.pain_score === '' ? 'non notée' : `${vitals.pain_score} sur 10`}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 11 }, (_, score) => (
            <Button
              key={score}
              type="button"
              size="icon"
              variant={vitals.pain_score === score ? 'default' : 'outline'}
              aria-pressed={vitals.pain_score === score}
              onClick={() => handleChange('pain_score', vitals.pain_score === score ? '' : score)}
            >
              {score}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
