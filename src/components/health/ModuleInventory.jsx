
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, XCircle, AlertTriangle, Server } from 'lucide-react';



export default function ModuleInventory({ moduleStatuses }) {
  const getStatusBadge = (status) => {
    switch (status) {
      case 'OK':
        return (
          <Badge className="bg-green-100 text-green-800 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            Opérationnel
          </Badge>
        );
      case 'PARTIAL':
        return (
          <Badge className="bg-yellow-100 text-yellow-800 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            Partiel
          </Badge>
        );
      case 'SIMULATED':
        return (
          <Badge className="bg-gray-100 text-gray-800 flex items-center gap-1">
            <XCircle className="w-3 h-3" />
            Simulé, non raccordé
          </Badge>
        );
      default:
        return (
          <Badge className="bg-red-100 text-red-800 flex items-center gap-1">
            <XCircle className="w-3 h-3" />
            Erreur
          </Badge>
        );
    }
  };


  return (
    <Card className="shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Server className="w-5 h-5 text-blue-600" />
          Inventaire des modules
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {Object.entries(moduleStatuses).map(([moduleKey, module]) => {
            return (
              <div key={moduleKey} className="flex items-center justify-between p-4 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h4 className="font-semibold text-slate-900">{module.name}</h4>
                    {getStatusBadge(module.status)}
                    {module.local && <Badge variant="outline">LOCAL</Badge>}
                  </div>
                  <p className="text-sm text-slate-600">{module.description}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Légende */}
        <div className="mt-6 p-4 bg-slate-50 rounded-lg">
          <h5 className="font-semibold text-slate-900 mb-2">Légende</h5>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-green-600" />
              <span className="text-slate-600">Opérationnel</span>
            </div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-yellow-600" />
              <span className="text-slate-600">Partiel</span>
            </div>
            <div className="flex items-center gap-2">
              <XCircle className="w-4 h-4 text-gray-600" />
              <span className="text-slate-600">Simulé : rien n'est transmis</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
