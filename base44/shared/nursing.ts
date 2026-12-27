/**
 * Soins infirmiers d'un cabinet : quels actes, et lesquels attendent un médecin.
 *
 * `asked` : l'acte demande une prescription (« B2 » de l'annexe I de l'arrêté royal du 18 juin 1990). Elle est
 * écrite, ou dite puis confirmée par écrit (art. 7quater, § 2 et § 4). Le cabinet peut vacciner d'après sa procédure
 * écrite. Les autres actes sont autonomes (« B1 »). `detailed` : la demande doit dire quoi, et combien.
 *
 * La même liste existe dans src/components/nursing/acts.js ; tests/unit/nursing.test.js vérifie qu'elles concordent.
 */
export const ACTS: Record<string, { asked: boolean; detailed: boolean }> = {
  parametres: { asked: false, detailed: false },
  plaie: { asked: false, detailed: false },
  suivi: { asked: false, detailed: false },
  education: { asked: false, detailed: false },
  sang: { asked: true, detailed: true },
  injection: { asked: true, detailed: true },
  vaccin: { asked: true, detailed: true },
  medicament: { asked: true, detailed: true },
  fils: { asked: true, detailed: false },
  bandage: { asked: true, detailed: false },
  oreilles: { asked: true, detailed: false },
  prelevement: { asked: true, detailed: true },
  ecg: { asked: true, detailed: false },
  spirometrie: { asked: true, detailed: false },
  tension24: { asked: true, detailed: false },
  sonde: { asked: true, detailed: false },
  autre: { asked: false, detailed: true },
};
export const isAct = (value: unknown): value is string => typeof value === 'string' && Object.hasOwn(ACTS, value);
/** Le seul acte qu'une procédure écrite du cabinet suffit à permettre. */
export const BY_PROCEDURE = ['vaccin'];
export const PLACES = ['cabinet', 'domicile', 'telephone'];

const addDays = (day: string, count: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

type Order = { tous_les?: number; jusqu_au?: string };
/** Suite d'une demande une fois le soin fait ce jour-là : le prochain jour, ou la fin. */
export const afterCare = (order: Order, day: string): { statut: string; prochain_le?: string } => {
  const next = order.tous_les ? addDays(day, order.tous_les) : '';
  return next && (!order.jusqu_au || next <= order.jusqu_au) ? { statut: 'active', prochain_le: next } : { statut: 'faite' };
};
