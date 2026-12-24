import React, { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import FirstLogin from './FirstLogin';
import Login from './Login';
import { ForgottenPassword, ResetPassword } from './Password';
import { tr } from '@/i18n/translate';
import { ENTRY_PATHS } from './paths';

const PAGES = [
  { paths: ENTRY_PATHS.LOGIN, title: 'Se connecter', Page: Login },
  { paths: ENTRY_PATHS.FIRST_LOGIN, title: 'Première connexion', Page: FirstLogin },
  { paths: ENTRY_PATHS.FORGOTTEN, title: 'Mot de passe oublié', Page: ForgottenPassword },
  { paths: ENTRY_PATHS.RESET, title: 'Nouveau mot de passe', Page: ResetPassword },
];

function PageTitle({ title, children }) {
  const { pathname } = useLocation();
  useEffect(() => { document.title = `${tr(title)}, FluxMed`; }, [title, pathname]);
  return children;
}

/** Chargée seule : la page de connexion ne contient aucun code du dossier médical. */
export default function Connexion() {
  return (
    <BrowserRouter>
      <Routes>
        {PAGES.flatMap(({ paths, title, Page }) => paths.map((path) => (
          <Route key={path} path={path} element={<PageTitle title={title}><Page /></PageTitle>} />
        )))}
      </Routes>
    </BrowserRouter>
  );
}
