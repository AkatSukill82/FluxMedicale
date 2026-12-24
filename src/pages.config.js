/**
 * pages.config.js - Page routing configuration
 * 
 * This file is AUTO-GENERATED. Do not add imports or modify PAGES manually.
 * Pages are auto-registered when you create files in the ./pages/ folder.
 * 
 * THE ONLY EDITABLE VALUE: mainPage
 * This controls which page is the landing page (shown when users visit the app).
 * 
 * Example file structure:
 * 
 *   import HomePage from './pages/HomePage';
 *   import Dashboard from './pages/Dashboard';
 *   import Settings from './pages/Settings';
 *   
 *   export const PAGES = {
 *       "HomePage": HomePage,
 *       "Dashboard": Dashboard,
 *       "Settings": Settings,
 *   }
 *   
 *   export const pagesConfig = {
 *       mainPage: "HomePage",
 *       Pages: PAGES,
 *   };
 * 
 * Example with Layout (wraps all pages):
 *
 *   import Home from './pages/Home';
 *   import Settings from './pages/Settings';
 *   import __Layout from './Layout.jsx';
 *
 *   export const PAGES = {
 *       "Home": Home,
 *       "Settings": Settings,
 *   }
 *
 *   export const pagesConfig = {
 *       mainPage: "Home",
 *       Pages: PAGES,
 *       Layout: __Layout,
 *   };
 *
 * To change the main page from HomePage to Dashboard, use find_replace:
 *   Old: mainPage: "HomePage",
 *   New: mainPage: "Dashboard",
 *
 * The mainPage value must match a key in the PAGES object exactly.
 */
import { lazyPage } from './lib/lazyPage';
import __Layout from './Layout.jsx';

// Chaque page est chargée quand on l'ouvre : l'écran de départ n'attend pas les autres.
const Agenda = lazyPage(() => import('./pages/Agenda'));
const Audit = lazyPage(() => import('./pages/Audit'));
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const Documentation = lazyPage(() => import('./pages/Documentation'));
const Facturation = lazyPage(() => import('./pages/Facturation'));
const Garde = lazyPage(() => import('./pages/Garde'));
const Inbox = lazyPage(() => import('./pages/Inbox'));
const Lettres = lazyPage(() => import('./pages/Lettres'));
const Nouveautes = lazyPage(() => import('./pages/Nouveautes'));
const Patients = lazyPage(() => import('./pages/Patients'));
const Prescriptions = lazyPage(() => import('./pages/Prescriptions'));
const ProfilMedecin = lazyPage(() => import('./pages/ProfilMedecin'));
const Securite = lazyPage(() => import('./pages/Securite'));
const Services = lazyPage(() => import('./pages/Services'));
const Statistiques = lazyPage(() => import('./pages/Statistiques'));
const Stock = lazyPage(() => import('./pages/Stock'));
const Utilisateurs = lazyPage(() => import('./pages/Utilisateurs'));

export const PAGES = {
    "Agenda": Agenda,
    "Audit": Audit,
    "Dashboard": Dashboard,
    "Documentation": Documentation,
    "Facturation": Facturation,
    "Garde": Garde,
    "Inbox": Inbox,
    "Lettres": Lettres,
    "Nouveautes": Nouveautes,
    "Patients": Patients,
    "Prescriptions": Prescriptions,
    "ProfilMedecin": ProfilMedecin,
    "Securite": Securite,
    "Services": Services,
    "Statistiques": Statistiques,
    "Stock": Stock,
    "Utilisateurs": Utilisateurs,
}

export const pagesConfig = {
    mainPage: "Dashboard",
    Pages: PAGES,
    Layout: __Layout,
};
