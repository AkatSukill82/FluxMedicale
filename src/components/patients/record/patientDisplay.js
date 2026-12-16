import { differenceInYears } from "date-fns";

export function patientDisplay(p) {
  const officialName = p?.name?.find(n => n.use === 'official') || p?.name?.[0] || {};
  const fullName = `${(officialName.given || []).join(' ')} ${officialName.family || ''}`.trim();
  const initials = `${officialName.given?.[0]?.[0] || ''}${officialName.family?.[0] || ''}`;
  const birth = p?.birthDate ? new Date(p.birthDate) : null;
  const age = birth && !isNaN(birth.getTime()) ? differenceInYears(new Date(), birth) : null;
  const niss = p?.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
  return { officialName, fullName, initials, age, niss };
}