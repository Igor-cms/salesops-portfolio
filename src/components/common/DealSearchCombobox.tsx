import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useClient } from '@/contexts/ClientContext';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { ChevronsUpDown, Loader2, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DealOption {
  id: string;
  pipedrive_id: string;
  title: string | null;
  organization_name: string | null;
  client_id?: string;
}

interface DealSearchComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  clientId?: string;
  placeholder?: string;
  className?: string;
}

export function DealSearchCombobox({
  value,
  onValueChange,
  clientId,
  placeholder = 'Buscar deal...',
  className,
}: DealSearchComboboxProps) {
  const { clients } = useClient();
  // Réplica completa: restringe a busca ao pipeline configurado do cliente.
  const pipelineId = clientId ? clients.find(c => c.id === clientId)?.pipedrive_pipeline_id : null;
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deals, setDeals] = useState<DealOption[]>([]);
  const [selectedDeal, setSelectedDeal] = useState<DealOption | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!open) return;
      
      setIsLoading(true);
      try {
        let query = supabase
          .from('pipedrive_deals')
          .select('id, pipedrive_id, title, organization_name, client_id')
          .eq('status', 'open')
          .order('title')
          .limit(30);

        if (searchQuery) {
          query = query.or(`title.ilike.%${searchQuery}%,organization_name.ilike.%${searchQuery}%`);
        }

        if (clientId) {
          query = query.eq('client_id', clientId);
          query = scopeDealsToPipeline(query, pipelineId);
        }

        const { data, error } = await query;
        if (error) throw error;
        setDeals(data || []);
      } catch (error) {
        console.error('Error searching deals:', error);
        setDeals([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, open, clientId, pipelineId]);

  // Carrega o deal exibido quando o value/cliente muda. Dois cuidados:
  // (1) pipedrive_id repete entre clientes — sem o filtro de client_id a busca
  //     acha o deal de OUTRO cliente (e .single() com 2+ linhas dá erro);
  // (2) sem recarregar quando o value muda (a guarda antiga era `!selectedDeal`),
  //     trocar de ticket na mesma tela mantinha o deal do ticket anterior.
  useEffect(() => {
    if (!value) {
      setSelectedDeal(null);
      return;
    }
    if (selectedDeal && selectedDeal.pipedrive_id === value) return;
    let query = supabase
      .from('pipedrive_deals')
      .select('id, pipedrive_id, title, organization_name, client_id')
      .eq('pipedrive_id', value);
    if (clientId) query = query.eq('client_id', clientId);
    query
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setSelectedDeal(data ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, clientId]);

  // Initial load when popover opens
  useEffect(() => {
    if (open && deals.length === 0 && !searchQuery) {
      setSearchQuery('');
    }
  }, [open]);

  const handleSelect = (deal: DealOption | null) => {
    if (deal) {
      onValueChange(deal.pipedrive_id);
      setSelectedDeal(deal);
    } else {
      onValueChange('');
      setSelectedDeal(null);
    }
    setOpen(false);
    setSearchQuery('');
  };

  const displayValue = selectedDeal
    ? selectedDeal.title || selectedDeal.organization_name || `Deal #${selectedDeal.pipedrive_id}`
    : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn('w-full justify-between font-normal', className)}
        >
          <span className="flex items-center gap-2 truncate">
            <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className={cn(!selectedDeal && 'text-muted-foreground')}>
              {displayValue}
            </span>
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Digite para buscar..."
            value={searchQuery}
            onValueChange={setSearchQuery}
          />
          <CommandList>
            <CommandEmpty>
              {isLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Buscando...
                </div>
              ) : (
                'Nenhum deal encontrado'
              )}
            </CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="none"
                onSelect={() => handleSelect(null)}
                className="text-muted-foreground"
              >
                Nenhum
              </CommandItem>
              {deals.map((deal) => (
                <CommandItem
                  key={deal.id}
                  value={deal.pipedrive_id}
                  onSelect={() => handleSelect(deal)}
                >
                  <div className="flex flex-col">
                    <span className="font-medium">
                      {deal.title || `Deal #${deal.pipedrive_id}`}
                    </span>
                    {deal.organization_name && (
                      <span className="text-xs text-muted-foreground">
                        {deal.organization_name}
                      </span>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
