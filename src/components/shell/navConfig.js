import {
  LayoutDashboard, Users, Calendar, MessageSquare, Pill, CreditCard,
  Phone, Package, BarChart3, BookOpen, Activity, Shield, User as UserIcon,
} from "lucide-react";

// Navigation principale : le quotidien d'abord, les modules ensuite.
export function buildNav(t) {
  return {
    primary: [
      { title: t('nav.dashboard'), short: 'Accueil', path: 'Dashboard', icon: LayoutDashboard },
      { title: t('nav.patients'), short: t('nav.patients'), path: 'Patients', icon: Users },
      { title: t('nav.agenda'), short: t('nav.agenda'), path: 'Agenda', icon: Calendar },
      { title: t('nav.messaging'), short: t('nav.messaging'), path: 'Inbox', icon: MessageSquare },
    ],
    secondary: [
      { title: 'Prescriptions', path: 'Prescriptions', icon: Pill },
      { title: t('nav.billing'), path: 'Facturation', icon: CreditCard },
      { title: t('nav.guard'), path: 'Garde', icon: Phone },
      { title: t('nav.stocks'), path: 'Stock', icon: Package },
      { title: t('nav.statistics'), path: 'Statistiques', icon: BarChart3 },
      { title: t('nav.documentation'), path: 'Documentation', icon: BookOpen },
    ],
    admin: [
      { title: t('nav.users'), path: 'Utilisateurs', icon: Users },
      { title: t('nav.audit'), path: 'Audit', icon: Activity },
      { title: t('nav.security'), path: 'Securite', icon: Shield },
    ],
    profile: { title: t('nav.profile'), path: 'ProfilMedecin', icon: UserIcon },
  };
}

export function findNavTitle(nav, pageName) {
  const all = [...nav.primary, ...nav.secondary, ...nav.admin, nav.profile];
  return all.find(i => i.path === pageName)?.title;
}