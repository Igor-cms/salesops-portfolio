import { useClient, Client, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Building2 } from 'lucide-react';

interface InternalClientSelectorProps {
  value: string | null;
  onChange: (clientId: string) => void;
  className?: string;
}

export function InternalClientSelector({ value, onChange, className }: InternalClientSelectorProps) {
  const { clients } = useClient();

  // Filter out ALL_CLIENTS special entry
  const selectableClients = clients.filter(c => c.id !== ALL_CLIENTS_ID);

  if (selectableClients.length === 0) {
    return null;
  }

  // If only one client, just show the name
  if (selectableClients.length === 1) {
    return (
      <div className={`flex items-center gap-2 text-sm text-muted-foreground ${className}`}>
        <Building2 className="h-4 w-4" />
        <span>{selectableClients[0].name}</span>
      </div>
    );
  }

  return (
    <Select value={value || ''} onValueChange={onChange}>
      <SelectTrigger className={`w-[200px] ${className}`}>
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          <SelectValue placeholder="Selecionar cliente" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {selectableClients.map((client) => (
          <SelectItem key={client.id} value={client.id}>
            {client.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
