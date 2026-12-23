import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { 
  Settings2, 
  GripVertical,
  RotateCcw
} from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { AVAILABLE_WIDGETS, DEFAULT_WIDGET_ORDER } from './widgetConfig';

const STORAGE_KEY = 'dashboard-widgets-config';

const estListe = (valeur) => Array.isArray(valeur) && valeur.every(id => typeof id === 'string');

/**
 * Configuration complète et cohérente : chaque widget figure une seule fois dans
 * `order`. Un nouveau widget prend sa place par défaut ; s'il est facultatif,
 * il est ajouté à la fin, masqué.
 */
const normaliser = (stored) => {
  const ids = AVAILABLE_WIDGETS.map(w => w.id);
  const order = [...new Set(estListe(stored?.order) ? stored.order : DEFAULT_WIDGET_ORDER)]
    .filter(id => ids.includes(id));
  DEFAULT_WIDGET_ORDER.forEach((id, index) => {
    if (!order.includes(id)) order.splice(index, 0, id);
  });
  const absents = ids.filter(id => !order.includes(id));
  const hidden = (estListe(stored?.hidden) ? stored.hidden : []).filter(id => ids.includes(id));
  return { order: [...order, ...absents], hidden: [...new Set([...hidden, ...absents])] };
};

export function useDashboardWidgets() {
  const [config, setConfig] = useState(() => {
    try {
      return normaliser(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'));
    } catch {
      return normaliser(null);
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  const visibleWidgets = config.order
    .filter(id => !config.hidden.includes(id))
    .map(id => AVAILABLE_WIDGETS.find(w => w.id === id))
    .filter(Boolean);

  const toggleWidget = (widgetId) => {
    setConfig(prev => {
      const isHidden = prev.hidden.includes(widgetId);
      return {
        ...prev,
        hidden: isHidden 
          ? prev.hidden.filter(id => id !== widgetId)
          : [...prev.hidden, widgetId]
      };
    });
  };

  const reorderWidgets = (newOrder) => {
    setConfig(prev => ({ ...prev, order: newOrder }));
  };

  const resetToDefault = () => {
    setConfig(normaliser(null));
  };

  return {
    config,
    visibleWidgets,
    toggleWidget,
    reorderWidgets,
    resetToDefault
  };
}

export default function DashboardWidgetManager({ config, toggleWidget, reorderWidgets, resetToDefault }) {
  const [open, setOpen] = useState(false);

  const handleDragEnd = (result) => {
    if (!result.destination) return;
    
    const items = Array.from(config.order);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);
    
    reorderWidgets(items);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 />
          Personnaliser
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-3">
            Personnaliser le tableau de bord
            <Button variant="ghost" size="sm" onClick={resetToDefault} className="text-muted-foreground">
              <RotateCcw className="w-4 h-4 mr-2" />
              Réinitialiser
            </Button>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-4">
          <p className="text-sm text-muted-foreground">
            Activez ou désactivez les widgets et réorganisez-les par glisser-déposer.
          </p>

          <DragDropContext onDragEnd={handleDragEnd}>
            <Droppable droppableId="widgets">
              {(provided) => (
                <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2">
                  {config.order.map((id, index) => {
                    const widget = AVAILABLE_WIDGETS.find(w => w.id === id);
                    if (!widget) return null;
                    const isVisible = !config.hidden.includes(widget.id);
                    
                    return (
                      <Draggable key={widget.id} draggableId={widget.id} index={index}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            className={`
                              flex items-center gap-3 p-3 rounded-lg border transition-all
                              ${snapshot.isDragging ? 'shadow-lg bg-background' : 'bg-muted/50'}
                              ${!isVisible ? 'opacity-60' : ''}
                            `}
                          >
                            <div {...provided.dragHandleProps} aria-label={`Déplacer ${widget.title}`} className="cursor-grab active:cursor-grabbing touch-none">
                              <GripVertical className="w-5 h-5 text-muted-foreground" />
                            </div>
                            
                            <div className="w-10 h-10 shrink-0 rounded-lg bg-background flex items-center justify-center border">
                              {widget.icon}
                            </div>
                            
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm">{widget.title}</p>
                              <p className="text-sm text-muted-foreground">{widget.description}</p>
                            </div>

                            <Switch
                              aria-label={`Afficher ${widget.title}`}
                              checked={isVisible}
                              onCheckedChange={() => toggleWidget(widget.id)}
                            />
                          </div>
                        )}
                      </Draggable>
                    );
                  })}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>

          <div className="pt-4 border-t">
            <p className="text-xs text-muted-foreground text-center">
              Les modifications sont enregistrées automatiquement
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}