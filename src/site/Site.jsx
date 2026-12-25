import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { tr } from '@/i18n/translate';
import { glide } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { sitePageOf } from './paths';
import { EDITEUR } from './editeur';
import Logo from '@/components/Logo';
import OtherLanguage from '@/components/OtherLanguage';
import { Cadre, SeConnecter } from './elements';
import Accueil from './pages/Accueil';
import Fonctions from './pages/Fonctions';
import VosDonnees from './pages/VosDonnees';
import EtatDesServices from './pages/EtatDesServices';
import Aide from './pages/Aide';
import MentionsLegales from './pages/MentionsLegales';
import Confidentialite from './pages/Confidentialite';

const NAV = [
  ['/fonctions', 'Fonctions'],
  ['/vos-donnees', 'Vos données'],
  ['/etat-des-services', 'État des services'],
  ['/aide', 'Aide'],
];

/** Titre et description propres à chaque page, et retour en haut. */
function usePageMeta() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const page = sitePageOf(pathname) || sitePageOf('/');
    document.title = tr(page.title);
    document.querySelector('meta[name="description"]')?.setAttribute('content', tr(page.description));
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
}

/** La page suivante arrive par le bas. Rien ne bouge à la première ouverture du site. */
function usePageMotion() {
  const { pathname } = useLocation();
  const main = useRef(null);
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    glide(main.current, { y: 16, fade: true });
  }, [pathname]);
  return main;
}

function Entete() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-white">
      <Cadre className="flex h-[4.5rem] items-center gap-3">
        <Link to="/" className="mr-auto flex min-h-11 items-center gap-2.5 rounded-xl text-xl font-black tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo className="h-9 w-9" />
          FluxMed
        </Link>
        <nav aria-label="Site" className="hidden items-center gap-1 lg:flex">
          {NAV.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => cn('flex min-h-11 items-center rounded-full px-4 font-bold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground')}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        {/* Au téléphone, la langue est dans le menu. */}
        <OtherLanguage short className="min-w-11 font-bold max-sm:hidden" />
        <SeConnecter className="px-5" />
        <button
          type="button"
          className="-mr-3 grid h-12 w-12 shrink-0 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          aria-expanded={open}
          aria-controls="menu-site"
          aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </Cadre>
      {open && (
        <nav id="menu-site" aria-label="Site" className="border-t border-border lg:hidden">
          <Cadre className="py-2">
            {NAV.map(([to, label]) => (
              <Link key={to} to={to} className="flex min-h-14 items-center border-b border-border text-lg font-bold sm:last:border-0">{label}</Link>
            ))}
            <OtherLanguage className="min-h-14 px-0 text-lg font-bold sm:hidden" />
          </Cadre>
        </nav>
      )}
    </header>
  );
}

function BandeauDemo() {
  return (
    <div role="note" className="bg-yellow-100 text-yellow-900">
      <Cadre className="py-3 text-[0.95rem] font-semibold leading-snug">
        Version de démonstration. Recip-e, MyCareNet et eHealthBox ne sont pas encore reliés.
        Ne l&apos;utilisez pas pour soigner et n&apos;y entrez aucun vrai patient.
      </Cadre>
    </div>
  );
}

function PiedDePage() {
  return (
    <footer className="bg-blue-900 text-blue-100">
      <Cadre className="grid gap-10 py-14 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="flex items-center gap-2.5 text-xl font-black text-white"><Logo className="h-9 w-9" />FluxMed</p>
          <p className="mt-4 max-w-[38ch] leading-relaxed">
            Logiciel en développement pour les médecins de Belgique. Ce site ne donne pas
            de conseil médical. En cas d&apos;urgence, appelez le 112.
          </p>
        </div>
        <ul className="space-y-1">
          {NAV.map(([to, label]) => (
            <li key={to}><Link to={to} className="inline-flex min-h-11 items-center font-bold text-white hover:underline">{label}</Link></li>
          ))}
        </ul>
        <ul className="space-y-1">
          <li><Link to="/mentions-legales" className="inline-flex min-h-11 items-center font-bold text-white hover:underline">Mentions légales</Link></li>
          <li><Link to="/confidentialite" className="inline-flex min-h-11 items-center font-bold text-white hover:underline">Confidentialité et cookies</Link></li>
          {EDITEUR.email && (
            <li><a href={`mailto:${EDITEUR.email}`} className="inline-flex min-h-11 items-center font-bold text-white hover:underline">Nous écrire</a></li>
          )}
        </ul>
      </Cadre>
    </footer>
  );
}

function Contenu() {
  usePageMeta();
  const main = usePageMotion();
  return (
    <div className="min-h-dvh bg-white text-foreground">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:font-bold focus:text-white">
        Aller au contenu
      </a>
      <Entete />
      <BandeauDemo />
      <main id="contenu" ref={main}>
        <Routes>
          <Route path="/fonctions" element={<Fonctions />} />
          <Route path="/vos-donnees" element={<VosDonnees />} />
          <Route path="/etat-des-services" element={<EtatDesServices />} />
          <Route path="/aide" element={<Aide />} />
          <Route path="/mentions-legales" element={<MentionsLegales />} />
          <Route path="/confidentialite" element={<Confidentialite />} />
          <Route path="*" element={<Accueil />} />
        </Routes>
      </main>
      <PiedDePage />
    </div>
  );
}

export default function Site() {
  return <BrowserRouter><Contenu /></BrowserRouter>;
}
