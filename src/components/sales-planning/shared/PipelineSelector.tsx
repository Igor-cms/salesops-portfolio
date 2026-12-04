import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useClientPipelines } from '@/hooks/sales-planning/useClientPipelines';

interface Props {
  clientId: string | null;
  value: string | null;
  onChange: (pipelineId: string) => void;
}

export function PipelineSelector({ clientId, value, onChange }: Props) {
  const { data: pipelines = [], isLoading } = useClientPipelines(clientId);

  return (
    <Select value={value ?? ''} onValueChange={onChange}>
      <SelectTrigger className="w-[220px]">
        <SelectValue placeholder={isLoading ? 'Carregando…' : 'Selecione pipeline'} />
      </SelectTrigger>
      <SelectContent>
        {pipelines.map((p) => (
          <SelectItem key={p.pipedrive_id} value={p.pipedrive_id}>
            {p.name}
          </SelectItem>
        ))}
        {pipelines.length === 0 && !isLoading && (
          <SelectItem value="__none" disabled>
            Sem pipelines sincronizados
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}
