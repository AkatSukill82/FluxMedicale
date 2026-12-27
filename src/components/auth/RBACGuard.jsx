import React from 'react';
import { Shield, AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { mayBill, postOf } from '@/lib/staff';

// Définition des rôles
export const ROLES = {
  ADMIN: 'admin',      // Médecin chef / Administrateur — accès complet
  EDITOR: 'editor',    // Médecin / Collaborateur — accès clinique + édition
  VIEWER: 'user'       // Secrétariat ou soins infirmiers : son métier dit ce qu'il voit (lib/staff.js)
};

/** Par métier (postOf). */
export const ROLE_LABELS = {
  admin: 'Administrateur',
  editor: 'Médecin',
  infirmier: 'Infirmier(ère)',
  secretaire_medicale: 'Secrétaire médical(e)',
  secretaire: 'Secrétaire',
};

export const ROLE_DESCRIPTIONS = {
  admin: 'Accès complet : gestion utilisateurs, configuration, données cliniques et facturation',
  editor: 'Accès clinique : consultation, prescription, facturation, sans gestion utilisateurs/système',
  infirmier: 'Lit le dossier médical partagé. Note ses soins, ses mesures et ses vaccins, et suit ce que le médecin demande. Ne prescrit pas, ne signe pas de certificat et ne facture pas',
  secretaire_medicale: 'Tout ce que fait le secrétariat. Écrit aussi le texte complet d\'une consultation, que le médecin termine. Facture et envoie au nom des médecins qui l\'autorisent',
  secretaire: 'Agenda, messagerie et stock. Crée les patients et tient à jour leur identité et leur mutuelle, pas le dossier médical. Prépare la consultation pour le médecin : le motif et ce que dit le patient. Ne facture pas',
};

export const ROLE_COLORS = {
  admin: { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200' },
  editor: { bg: 'bg-blue-100', text: 'text-blue-800', border: 'border-blue-200' },
  infirmier: { bg: 'bg-sky-100', text: 'text-sky-800', border: 'border-sky-200' },
  secretaire_medicale: { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-200' },
  secretaire: { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-200' },
};

// Permissions granulaires
export const PERMISSIONS = {
  // Administration
  VIEW_USERS: 'view_users',
  MANAGE_USERS: 'manage_users',
  VIEW_AUDIT: 'view_audit',
  EXPORT_DATA: 'export_data',
  MANAGE_SETTINGS: 'manage_settings',

  // Patients
  VIEW_PATIENTS: 'view_patients',
  CREATE_PATIENTS: 'create_patients',
  EDIT_PATIENTS: 'edit_patients',

  // Agenda
  VIEW_CALENDAR: 'view_calendar',
  CREATE_APPOINTMENTS: 'create_appointments',
  EDIT_APPOINTMENTS: 'edit_appointments',
  CANCEL_APPOINTMENTS: 'cancel_appointments',

  // Données cliniques
  VIEW_MEDICAL_DATA: 'view_medical_data',
  EDIT_MEDICAL_DATA: 'edit_medical_data',
  RECORD_MEASURES: 'record_measures', // mesures, dépistages et tâches de suivi
  CREATE_CONSULTATIONS: 'create_consultations',
  EDIT_CONSULTATIONS: 'edit_consultations',
  VIEW_PRESCRIPTIONS: 'view_prescriptions',
  CREATE_PRESCRIPTIONS: 'create_prescriptions',

  // Messagerie interne du cabinet
  VIEW_MESSAGES: 'view_messages',

  // Facturation
  VIEW_INVOICES: 'view_invoices',
  CREATE_INVOICES: 'create_invoices',
  EDIT_INVOICES: 'edit_invoices',
  DELETE_INVOICES: 'delete_invoices',
  SEND_INVOICES: 'send_invoices'
};

/** Agenda et partie administrative : le serveur l'écrit (fonction « secretariat ») et refuse le reste. */
const FRONT_DESK = [
  PERMISSIONS.VIEW_PATIENTS,
  PERMISSIONS.CREATE_PATIENTS,
  PERMISSIONS.EDIT_PATIENTS,
  PERMISSIONS.VIEW_CALENDAR,
  PERMISSIONS.CREATE_APPOINTMENTS,
  PERMISSIONS.EDIT_APPOINTMENTS,
  PERMISSIONS.CANCEL_APPOINTMENTS,
  PERMISSIONS.VIEW_MESSAGES,
];

// Permissions par métier
const ROLE_PERMISSIONS = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS), // Tout

  [ROLES.EDITOR]: [
    // Patients
    PERMISSIONS.VIEW_PATIENTS,
    PERMISSIONS.CREATE_PATIENTS,
    PERMISSIONS.EDIT_PATIENTS,
    // Agenda
    PERMISSIONS.VIEW_CALENDAR,
    PERMISSIONS.CREATE_APPOINTMENTS,
    PERMISSIONS.EDIT_APPOINTMENTS,
    PERMISSIONS.CANCEL_APPOINTMENTS,
    // Clinique
    PERMISSIONS.VIEW_MEDICAL_DATA,
    PERMISSIONS.EDIT_MEDICAL_DATA,
    PERMISSIONS.RECORD_MEASURES,
    PERMISSIONS.CREATE_CONSULTATIONS,
    PERMISSIONS.EDIT_CONSULTATIONS,
    PERMISSIONS.VIEW_PRESCRIPTIONS,
    PERMISSIONS.CREATE_PRESCRIPTIONS,
    PERMISSIONS.VIEW_MESSAGES,
    // Facturation
    PERMISSIONS.VIEW_INVOICES,
    PERMISSIONS.CREATE_INVOICES,
    PERMISSIONS.EDIT_INVOICES,
    PERMISSIONS.SEND_INVOICES,
    // Export
    PERMISSIONS.EXPORT_DATA,
  ],

  infirmier: [...FRONT_DESK, PERMISSIONS.VIEW_MEDICAL_DATA, PERMISSIONS.RECORD_MEASURES, PERMISSIONS.VIEW_PRESCRIPTIONS],
  secretaire_medicale: FRONT_DESK,
  secretaire: FRONT_DESK,
};

/** Avec l'autorisation d'un médecin (Paramètres › Cabinet). Le serveur la revérifie à chaque demande : ceci n'ouvre que les menus. */
const BILLING_FOR_DOCTOR = [PERMISSIONS.VIEW_INVOICES, PERMISSIONS.CREATE_INVOICES, PERMISSIONS.SEND_INVOICES];

// Hook principal
export const usePermissions = (user) => {
  const post = user && postOf(user);
  const perms = [...(ROLE_PERMISSIONS[post] || []), ...(mayBill(user) && user.facture_pour?.length ? BILLING_FOR_DOCTOR : [])];
  const hasPermission = (permission) => perms.includes(permission);

  const hasAnyPermission = (permissions) => {
    return permissions.some(p => hasPermission(p));
  };

  const hasRole = (role) => {
    if (!user) return false;
    return user.role === role;
  };

  const hasMinRole = (minRole) => {
    if (!user) return false;
    const hierarchy = [ROLES.VIEWER, ROLES.EDITOR, ROLES.ADMIN];
    return hierarchy.indexOf(user.role) >= hierarchy.indexOf(minRole);
  };

  const isAdmin = () => hasRole(ROLES.ADMIN);
  const isEditor = () => hasRole(ROLES.EDITOR);
  const isViewer = () => hasRole(ROLES.VIEWER);
  const isMedecin = () => hasMinRole(ROLES.EDITOR); // editor + admin
  const isSecretaire = () => hasRole(ROLES.VIEWER);

  return {
    hasPermission,
    hasAnyPermission,
    hasRole,
    hasMinRole,
    isAdmin,
    isEditor,
    isViewer,
    isMedecin,
    isSecretaire,
    userRole: user?.role,
    roleLabel: ROLE_LABELS[post] || 'Inconnu',
    permissions: perms
  };
};

// Composant de garde
export default function RBACGuard({ 
  children, 
  user, 
  permission, 
  permissions: requiredPermissions,
  role, 
  minRole,
  fallback 
}) {
  const { hasPermission, hasAnyPermission, hasRole, hasMinRole } = usePermissions(user);

  const hasAccess = () => {
    if (permission && !hasPermission(permission)) return false;
    if (requiredPermissions && !hasAnyPermission(requiredPermissions)) return false;
    if (role && !hasRole(role)) return false;
    if (minRole && !hasMinRole(minRole)) return false;
    return true;
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center h-64">
        <Card className="p-5">
          <CardContent className="text-center">
            <Shield className="w-12 h-12 mx-auto text-slate-400 mb-3" />
            <p className="text-slate-600">Authentification requise</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!hasAccess()) {
    if (fallback) return fallback;

    return (
      <div className="flex items-center justify-center h-64">
        <Card className="p-5 border-red-200 bg-red-50">
          <CardContent className="text-center">
            <AlertTriangle className="w-12 h-12 mx-auto text-red-500 mb-3" />
            <h3 className="text-lg font-semibold text-red-900 mb-2">Accès restreint</h3>
            <p className="text-red-700 mb-4">
              Vous n'avez pas les permissions nécessaires pour accéder à cette section.
            </p>
            <div className="text-sm text-red-600 bg-red-100 p-3 rounded">
              <p><strong>Votre rôle :</strong> {ROLE_LABELS[postOf(user)]}</p>
              {permission && <p><strong>Permission requise :</strong> {permission}</p>}
              {minRole && <p><strong>Rôle minimum requis :</strong> {ROLE_LABELS[minRole]}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return children;
}