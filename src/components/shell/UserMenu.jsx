import React from "react";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { LogOut, User as UserIcon } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";

export default function UserMenu({ user, t, onLogout }) {
  const navigate = useNavigate();
  const initials = (user?.full_name || "").split(" ").map(s => s[0]).slice(0, 2).join("").toUpperCase();
  const roleLabel = user?.role === 'admin' ? 'ADMIN' : user?.role === 'editor' ? t('common.editor') : t('common.reader');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold hover:ring-2 hover:ring-border transition">
          {initials || "?"}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-medium">
            {(user?.role === 'admin' || user?.role === 'editor') ? 'Dr. ' : ''}{user?.full_name}
          </p>
          <p className="text-xs text-muted-foreground">{t('common.connected')} · {roleLabel}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate(createPageUrl('ProfilMedecin'))}>
          <UserIcon className="w-4 h-4 mr-2" />
          {t('nav.profile')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onLogout} className="text-destructive focus:text-destructive">
          <LogOut className="w-4 h-4 mr-2" />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}