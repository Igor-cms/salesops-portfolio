// Editor de layout do Account Portal (só equipe): arrasta para reordenar os
// blocos e liga/desliga o que o cliente vê. Grava em client_portal_sections; o
// cliente passa a ver exatamente esta ordem.
import { useEffect, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, EyeOff, GripVertical, Lock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import type { PortalSectionResolved } from '@/hooks/useAccountPortal';

function SectionRow({
  section,
  onToggle,
}: {
  section: PortalSectionResolved;
  onToggle: (key: string, visible: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.key,
    disabled: section.locked,
  });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 rounded-lg border p-3 ${
        section.visible ? 'bg-card' : 'border-dashed bg-muted/30'
      }`}
    >
      {section.locked ? (
        <span className="text-muted-foreground" title="Bloco fixo — sempre visível">
          <Lock className="h-4 w-4" />
        </span>
      ) : (
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none text-muted-foreground"
          aria-label={`Reordenar ${section.label}`}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}

      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${section.visible ? '' : 'text-muted-foreground'}`}>
          {section.label}
        </p>
        <p className="truncate text-xs text-muted-foreground">{section.description}</p>
      </div>

      {section.locked ? (
        <span className="text-[11px] text-muted-foreground">sempre visível</span>
      ) : (
        <div className="flex items-center gap-2">
          {section.visible ? (
            <Eye className="h-4 w-4 text-muted-foreground" />
          ) : (
            <EyeOff className="h-4 w-4 text-muted-foreground" />
          )}
          <Switch
            checked={section.visible}
            onCheckedChange={(checked) => onToggle(section.key, checked)}
            aria-label={`Mostrar ${section.label} para o cliente`}
          />
        </div>
      )}
    </div>
  );
}

export default function PortalLayoutEditor({
  sections,
  onToggle,
  onReorder,
}: {
  sections: PortalSectionResolved[];
  onToggle: (key: string, visible: boolean) => void;
  onReorder: (ordered: PortalSectionResolved[]) => void;
}) {
  // Ordem local para o drag (espelha o servidor, persiste ao soltar).
  const [items, setItems] = useState(sections);
  useEffect(() => setItems(sections), [sections]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const next = arrayMove(
      items,
      items.findIndex((i) => i.key === active.id),
      items.findIndex((i) => i.key === over.id),
    );
    setItems(next);
    onReorder(next);
  };

  const hiddenCount = items.filter((s) => !s.visible).length;

  return (
    <Card className="border-primary/40">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Layout do portal</CardTitle>
        <p className="text-xs text-muted-foreground">
          Arraste para reordenar e use o botão para esconder um bloco do cliente. Salva sozinho e
          vale só para esta conta.
          {hiddenCount > 0 && ` ${hiddenCount} bloco${hiddenCount > 1 ? 's' : ''} escondido${hiddenCount > 1 ? 's' : ''}.`}
        </p>
      </CardHeader>
      <CardContent>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.key)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {items.map((s) => (
                <SectionRow key={s.key} section={s} onToggle={onToggle} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </CardContent>
    </Card>
  );
}
