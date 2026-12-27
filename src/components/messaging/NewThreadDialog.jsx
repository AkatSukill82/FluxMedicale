import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

import {
  User,
  Users,
  UserCircle,
  Search,
  AlertCircle,
  Loader2,
  X,
  Building2
} from 'lucide-react';
import { toast } from 'sonner';
import { handleError } from '../utils/ErrorHandler';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import PatientPicker from '../communication/PatientPicker';
import { ROLE_LABELS } from '../auth/RBACGuard';
import { postOf } from '@/lib/staff';


function UserRow({ user, selected, onToggle, getInitials, isCabinetMember = false }) {
  return (
    <div
      onClick={onToggle}
      className={`flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors ${
        selected 
          ? 'bg-blue-50 border border-blue-200' 
          : 'hover:bg-slate-50'
      }`}
    >
      <Checkbox checked={selected} aria-label={`Sélectionner ${user.full_name || user.email}`} />
      <Avatar className="w-8 h-8">
        <AvatarFallback className={`text-xs ${isCabinetMember ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200'}`}>
          {getInitials(user.full_name || user.email)}
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm truncate">{user.full_name || user.email}</p>
        <p className="text-xs text-slate-500 truncate">{user.email}</p>
      </div>
      <div className="flex items-center gap-1">
        {isCabinetMember && (
          <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-700 border-emerald-200">
            Cabinet
          </Badge>
        )}
        {user.role && (
          <Badge variant="outline" className="text-xs">
            {ROLE_LABELS[postOf(user)]}
          </Badge>
        )}
      </div>
    </div>
  );
}

export default function NewThreadDialog({ 
  open, 
  onOpenChange, 
  users, 
  currentUser,
  patientContext,
  onThreadCreated 
}) {
  const [threadType, setThreadType] = useState(patientContext ? 'patient' : 'direct');
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [title, setTitle] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(patientContext || null);


  const { data: patients = [], isLoading: patientsLoading } = useQuery({
    queryKey: ['patientsForMessaging'],
    queryFn: () => base44.entities.Patient.list('-created_date'),
    enabled: open && threadType === 'patient' && !patientContext
  });


  const { data: cabinets = [] } = useQuery({
    queryKey: ['cabinetsForMessaging'],
    queryFn: () => base44.entities.Cabinet.filter({ actif: true })
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const participants = [...new Set([currentUser.email, ...selectedUsers])];
      
      // Un patient choisi puis abandonné (changement de type) ne doit pas rester lié.
      const patientLie = threadType === 'patient' ? selectedPatient : null;

      const thread = await base44.entities.MessageThread.create({
        title: (threadType !== 'direct' && title.trim()) || undefined,
        type: threadType,
        participants,
        patient_id: patientLie?.id,
        patient_name: getPatientDisplayName(patientLie) || undefined,
        is_urgent: isUrgent,
        is_archived: false, // la liste des conversations filtre sur cette valeur
        last_message_at: new Date().toISOString()
      });

      return thread;
    },
    onSuccess: (thread) => {
      toast.success('Conversation créée');
      onThreadCreated(thread);
      resetForm();
      onOpenChange(false);
    },
    onError: (error) => handleError(error, "La conversation n'a pas été créée")
  });

  const choisirType = (type) => {
    setThreadType(type);
    // Une conversation directe n'a qu'un interlocuteur.
    if (type === 'direct') setSelectedUsers(prev => prev.slice(0, 1));
  };

  const resetForm = () => {
    setThreadType(patientContext ? 'patient' : 'direct');

    setSelectedUsers([]);
    setTitle('');
    setIsUrgent(false);
    setSearchQuery('');
    setSelectedPatient(patientContext || null);
  };

  const toggleUser = (email) => {
    setSelectedUsers(prev => 
      prev.includes(email) 
        ? prev.filter(e => e !== email)
        : threadType === 'direct' ? [email] : [...prev, email]
    );
  };

  // Find cabinets the current user belongs to
  const myCabinets = cabinets.filter(c => c.medecins?.includes(currentUser?.email));
  
  // La liste des utilisateurs peut être refusée à qui n'est pas administrateur : les
  // médecins inscrits dans les cabinets restent joignables par leur adresse.
  const known = new Set(users.map(u => u.email));
  const cabinetOnly = [...new Set(cabinets.flatMap(c => c.medecins || []))]
    .filter(email => !known.has(email))
    .map(email => ({ email }));

  const filteredUsers = [...users, ...cabinetOnly].filter(u => {
    if (u.email === currentUser?.email) return false;
    if (!searchQuery) return true;
    return (
      u.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  // Group users: cabinet colleagues first, then others
  const cabinetColleagueEmails = new Set(
    myCabinets.flatMap(c => (c.medecins || []).filter(e => e !== currentUser?.email))
  );
  
  const cabinetColleagues = filteredUsers.filter(u => cabinetColleagueEmails.has(u.email));
  const otherUsers = filteredUsers.filter(u => !cabinetColleagueEmails.has(u.email));

  const selectAllCabinetMembers = (cabinet) => {
    const members = (cabinet.medecins || []).filter(e => e !== currentUser?.email);
    setSelectedUsers(prev => {
      const newSet = new Set([...prev, ...members]);
      return [...newSet];
    });
  };

  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const canCreate = !!currentUser && selectedUsers.length > 0 && (threadType !== 'patient' || !!selectedPatient);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) resetForm(); onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nouvelle conversation</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Type de conversation */}
          <div className="flex gap-2">
            <Button
              type="button"
              variant={threadType === 'direct' ? 'default' : 'outline'}
              size="sm"
              onClick={() => choisirType('direct')}
              className="flex-1"
            >
              <User className="w-4 h-4 mr-2" /> Direct
            </Button>
            <Button
              type="button"
              variant={threadType === 'group' ? 'default' : 'outline'}
              size="sm"
              onClick={() => choisirType('group')}
              className="flex-1"
            >
              <Users className="w-4 h-4 mr-2" /> Groupe
            </Button>
            <Button
              type="button"
              variant={threadType === 'patient' ? 'default' : 'outline'}
              size="sm"
              onClick={() => choisirType('patient')}
              className="flex-1"
            >
              <UserCircle className="w-4 h-4 mr-2" /> Patient
            </Button>
          </div>

          {/* Titre (pour groupe ou patient) */}
          {(threadType === 'group' || threadType === 'patient') && (
            <div>
              <Label htmlFor="thread-title">Titre de la conversation</Label>
              <Input
                id="thread-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Discussion cas complexe"
              />
            </div>
          )}

          {/* Sélection patient */}
          {threadType === 'patient' && !patientContext && (
            <div>
              <Label htmlFor="thread-patient">Patient concerné *</Label>
              <PatientPicker
                id="thread-patient"
                patients={patients}
                isLoading={patientsLoading}
                value={selectedPatient?.id}
                onSelect={setSelectedPatient}
              />
            </div>
          )}

          {patientContext && (
            <div className="p-3 bg-green-50 rounded-lg">
              <p className="text-sm text-green-700">
                <UserCircle className="w-4 h-4 inline mr-2" />
                Discussion liée au patient sélectionné
              </p>
            </div>
          )}

          {/* Recherche utilisateurs */}
          <div>
            <Label>Participants</Label>
            <div className="relative mt-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Rechercher un collègue..."
                aria-label="Rechercher un collègue"
                className="pl-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Utilisateurs sélectionnés */}
          {selectedUsers.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedUsers.map(email => {
                const user = users.find(u => u.email === email);
                return (
                  <Badge key={email} variant="secondary" className="gap-1">
                    {user?.full_name || email}
                    <button type="button" aria-label={`Retirer ${user?.full_name || email}`} onClick={() => toggleUser(email)}>
                      <X className="w-3 h-3 ml-1" />
                    </button>
                  </Badge>
                );
              })}
            </div>
          )}

          {/* Liste des utilisateurs */}
          <ScrollArea className="h-60 border rounded-lg">
            <div className="p-2 space-y-1">
              {/* Cabinet colleagues section */}
              {cabinetColleagues.length > 0 && (
                <>
                  {myCabinets.map(cabinet => {
                    const membersInList = cabinetColleagues.filter(u => 
                      cabinet.medecins?.includes(u.email)
                    );
                    if (membersInList.length === 0) return null;
                    return (
                      <div key={cabinet.id}>
                        <div className="flex items-center justify-between gap-3 px-2 py-1.5 mt-1">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                            <Building2 className="w-3.5 h-3.5" />
                            {cabinet.nom}
                          </div>
                          {threadType !== 'direct' && (
                            <button
                              type="button"
                              onClick={() => selectAllCabinetMembers(cabinet)}
                              className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                            >
                              Tout sélectionner
                            </button>
                          )}
                        </div>
                        {membersInList.map(user => (
                          <UserRow 
                            key={user.email} 
                            user={user} 
                            selected={selectedUsers.includes(user.email)}
                            onToggle={() => toggleUser(user.email)}
                            getInitials={getInitials}
                            isCabinetMember
                          />
                        ))}
                      </div>
                    );
                  })}
                  {otherUsers.length > 0 && (
                    <div className="px-2 py-1.5 mt-2 text-xs font-semibold text-slate-500">
                      Autres utilisateurs
                    </div>
                  )}
                </>
              )}
              {/* Other users */}
              {(cabinetColleagues.length === 0 ? filteredUsers : otherUsers).map(user => (
                <UserRow 
                  key={user.email} 
                  user={user} 
                  selected={selectedUsers.includes(user.email)}
                  onToggle={() => toggleUser(user.email)}
                  getInitials={getInitials}
                />
              ))}
              {filteredUsers.length === 0 && (
                <p className="text-center text-sm text-slate-500 py-4">
                  {searchQuery
                    ? 'Aucun collègue ne correspond.'
                    : "Aucun collègue à afficher. L'administrateur peut ajouter les médecins dans la fiche du cabinet."}
                </p>
              )}
            </div>
          </ScrollArea>

          {/* Urgent */}
          <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500" />
              <span className="text-sm font-medium">Marquer comme urgent</span>
            </div>
            <Switch aria-label="Marquer comme urgent" checked={isUrgent} onCheckedChange={setIsUrgent} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { resetForm(); onOpenChange(false); }}>
            Annuler
          </Button>
          <Button 
            onClick={() => createMutation.mutate()}
            disabled={!canCreate || createMutation.isPending}
          >
            {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Créer la conversation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}