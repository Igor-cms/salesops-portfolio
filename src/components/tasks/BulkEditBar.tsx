import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { X, Flag, User, Building2, Calendar } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Task } from '@/hooks/useTasks';

interface Client {
  id: string;
  name: string;
}

interface SalesRep {
  id: string;
  full_name: string | null;
  email: string;
}

type EditableTaskField = 'assigned_to' | 'priority' | 'client_id' | 'due_date';
type TaskBulkUpdates = Pick<Partial<Task>, EditableTaskField>;

interface BulkEditBarProps {
  selectedCount: number;
  clients: Client[];
  salesReps: SalesRep[];
  onApply: (updates: TaskBulkUpdates) => void;
  onClearSelection: () => void;
}

export function BulkEditBar({ selectedCount, clients, salesReps, onApply, onClearSelection }: BulkEditBarProps) {
  const [field, setField] = useState<EditableTaskField | ''>('');
  const [value, setValue] = useState<string>('');

  const handleApply = () => {
    if (!field || !value) return;
    const updates: TaskBulkUpdates = {};
    if (field === 'assigned_to') updates.assigned_to = value;
    if (field === 'priority') updates.priority = value;
    if (field === 'client_id') updates.client_id = value;
    if (field === 'due_date') updates.due_date = value;
    onApply(updates);
    setField('');
    setValue('');
  };

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-card border border-border shadow-xl rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap"
        >
          <span className="text-sm font-medium text-foreground whitespace-nowrap">
            {selectedCount} task{selectedCount !== 1 ? 's' : ''} selected
          </span>

          <Select value={field} onValueChange={(v) => {
            if (v === 'assigned_to' || v === 'priority' || v === 'client_id' || v === 'due_date') setField(v);
            setValue('');
          }}>
            <SelectTrigger className="w-[150px] h-9 text-sm">
              <SelectValue placeholder="Edit field..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="assigned_to">
                <span className="flex items-center gap-2"><User className="h-3.5 w-3.5" />Responsible</span>
              </SelectItem>
              <SelectItem value="priority">
                <span className="flex items-center gap-2"><Flag className="h-3.5 w-3.5" />Priority</span>
              </SelectItem>
              <SelectItem value="client_id">
                <span className="flex items-center gap-2"><Building2 className="h-3.5 w-3.5" />Client</span>
              </SelectItem>
              <SelectItem value="due_date">
                <span className="flex items-center gap-2"><Calendar className="h-3.5 w-3.5" />Due Date</span>
              </SelectItem>
            </SelectContent>
          </Select>

          {field === 'assigned_to' && (
            <Select value={value} onValueChange={setValue}>
              <SelectTrigger className="w-[180px] h-9 text-sm">
                <SelectValue placeholder="Select responsible" />
              </SelectTrigger>
              <SelectContent>
                {[...salesReps].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((rep) => (
                  <SelectItem key={rep.id} value={rep.id}>{rep.full_name || rep.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {field === 'priority' && (
            <Select value={value} onValueChange={setValue}>
              <SelectTrigger className="w-[140px] h-9 text-sm">
                <SelectValue placeholder="Select priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="low"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-blue-500" />Low</span></SelectItem>
                <SelectItem value="medium"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-yellow-500" />Medium</span></SelectItem>
                <SelectItem value="high"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-orange-500" />High</span></SelectItem>
                <SelectItem value="urgent"><span className="flex items-center gap-2"><Flag className="h-3 w-3 text-red-500" />Urgent</span></SelectItem>
              </SelectContent>
            </Select>
          )}

          {field === 'client_id' && (
            <Select value={value} onValueChange={setValue}>
              <SelectTrigger className="w-[180px] h-9 text-sm">
                <SelectValue placeholder="Select client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {field === 'due_date' && (
            <Input type="date" value={value} onChange={(e) => setValue(e.target.value)} className="w-[160px] h-9 text-sm" />
          )}

          <Button size="sm" onClick={handleApply} disabled={!field || !value}>
            Apply
          </Button>

          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClearSelection}>
            <X className="h-4 w-4" />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
