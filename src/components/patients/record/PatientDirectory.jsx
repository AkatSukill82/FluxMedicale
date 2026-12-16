import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Button } from "@/components/ui/button";
import { Search, UserPlus, ChevronRight, AlertTriangle, Users } from "lucide-react";
import EIDReaderButton from "../EIDReaderButton";
import NewPatientDialog from "../NewPatientDialog";
import OfflineBanner from "../../offline/OfflineBanner";
import PageHeader from "@/components/layout/PageHeader";
import InsuranceChip from "./InsuranceChip";
import { patientDisplay } from "./patientDisplay";

export default function PatientDirectory({ patients, isLoading, t, initialSearch = "" }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState(initialSearch);
  const [showNew, setShowNew] = useState(false);
  const open = (p) => p && navigate(createPageUrl(`Patients?patient=${p.id}`));

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return patients
      .map(p => ({ p, d: patientDisplay(p) }))
      .filter(({ p, d }) => !q || d.fullName.toLowerCase().includes(q) || d.niss.includes(q) || (p.birthDate || '').includes(q));
  }, [patients, query]);

  return (
    <div className="max-w-[120rem] mx-auto p-4 md:p-6 lg:p-8 space-y-5">
      <OfflineBanner />
      <PageHeader
        title={t('patient.allPatients')}
        description={`${patients.length} dossiers`}
        actions={
          <>
            <EIDReaderButton onPatientFound={open} onPatientCreated={open} variant="outline" />
            <Button onClick={() => setShowNew(true)} className="gap-2">
              <UserPlus />
              {t('patient.newPatient')}
            </Button>
          </>
        }
      />

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom, NISS ou date de naissance"
          className="w-full h-11 pl-10 pr-4 rounded-lg border bg-card text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      {isLoading ? (
        <div className="bg-card border rounded-xl divide-y">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-14 px-4 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-secondary animate-pulse" />
              <div className="h-3 w-48 rounded bg-secondary animate-pulse" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-card border rounded-xl p-12 text-center">
          <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
          <p className="text-sm text-muted-foreground">Aucun patient trouvé</p>
        </div>
      ) : (
        <div className="bg-card border rounded-xl overflow-hidden">
          <div className="hidden md:grid grid-cols-[2fr_1.2fr_1.2fr_1.6fr_24px] gap-4 px-4 h-10 items-center border-b text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Nom</span><span>Naissance</span><span>NISS</span><span>Assurance</span><span />
          </div>
          <div className="divide-y">
            {rows.map(({ p, d }) => (
              <button
                key={p.id}
                onClick={() => open(p)}
                className="group w-full text-left px-4 py-3 md:py-0 md:h-14 hover:bg-secondary/60 transition-colors flex md:grid md:grid-cols-[2fr_1.2fr_1.2fr_1.6fr_24px] gap-3 md:gap-4 items-center"
              >
                <span className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold flex-shrink-0">{d.initials}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium truncate">
                      {d.fullName}
                      {p.allergies && <AlertTriangle className="w-3.5 h-3.5 text-destructive flex-shrink-0" />}
                    </span>
                    <span className="md:hidden block text-xs text-muted-foreground">
                      {d.age !== null && `${d.age} ans`}{d.age !== null && d.niss && ' · '}{d.niss && <span className="font-mono">***{d.niss.slice(-4)}</span>}
                    </span>
                  </span>
                </span>
                <span className="hidden md:block text-sm font-mono">
                  {p.birthDate}{d.age !== null && <span className="font-sans text-muted-foreground"> · {d.age} ans</span>}
                </span>
                <span className="hidden md:block text-sm font-mono text-muted-foreground">{d.niss ? `***${d.niss.slice(-4)}` : '—'}</span>
                <span className="flex-shrink-0"><InsuranceChip status={p.insurance_status} mutuelle={p.mutuelle} className="hidden sm:inline-flex" /></span>
                <ChevronRight className="w-4 h-4 text-muted-foreground md:opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ))}
          </div>
        </div>
      )}

      <NewPatientDialog isOpen={showNew} onClose={() => setShowNew(false)} />
    </div>
  );
}