// Faixa do "Foco do dia" no topo do Copiloto: o recorte que o gestor definiu
// para hoje. Ela aparece já aplicada — a pessoa abre o Copiloto e a fila está
// no alvo, sem precisar montar filtro. Sair do foco é um clique.
import { useState, type ReactNode } from 'react';
import { Loader2, Pencil, Target, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { MultiSelectFilter } from '@/components/copilot/MultiSelectFilter';
import { useCopilotFocus, type CopilotFocus } from '@/hooks/useCopilotFocus';

const TODOS = '__todos__';


// O recado do gestor vem longo de verdade (os de hoje têm de 900 a 3.200
// caracteres). Solto num parágrafo, empurra a fila para fora da tela — então
// nasce recolhido em 2 linhas, com quebras e marcadores preservados.
function FocusNote({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const linhas = texto.split('\n').map(l => l.trim()).filter(Boolean);
  const curto = texto.length <= 180 && linhas.length <= 2;

  if (curto) return <p className="text-xs text-muted-foreground">{texto}</p>;

  return (
    <div className="text-xs text-muted-foreground">
      {aberto ? (
        <div className="mt-1 max-h-64 space-y-1 overflow-y-auto pr-1">
          {linhas.map((l, i) => {
            const marcador = /^[-*•]\s+/.test(l);
            const titulo = /^#{1,3}\s+/.test(l) || (l.length < 60 && l.endsWith(':'));
            if (titulo) {
              return (
                <p key={i} className="pt-1 font-semibold text-foreground">
                  {l.replace(/^#{1,3}\s+/, '')}
                </p>
              );
            }
            return marcador ? (
              <p key={i} className="flex gap-1.5 pl-1">
                <span className="text-muted-foreground/60">•</span>
                <span>{l.replace(/^[-*•]\s+/, '')}</span>
              </p>
            ) : (
              <p key={i}>{l}</p>
            );
          })}
        </div>
      ) : (
        <p className="line-clamp-2">{linhas.join(' ')}</p>
      )}
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        className="mt-0.5 font-medium text-foreground underline-offset-2 hover:underline"
      >
        {aberto ? 'ver menos' : 'ver mais'}
      </button>
    </div>
  );
}

export function CopilotFocusBar({
  clientId,
  userId,
  isManager,
  pipelines,
  stages,
  people,
  aplicado,
  onAplicar,
  onLimpar,
  acoes,
}: {
  clientId: string;
  userId: string | null | undefined;
  isManager: boolean;
  pipelines: { id: string; name: string }[];
  stages: { id: string; name: string; pipelineId: string | null }[];
  people: { id: string; label: string }[];
  aplicado: boolean;
  onAplicar: (focus: CopilotFocus) => void;
  onLimpar: () => void;
  /** Botões da direita (ver lista, preparar copies) — a fila mora na página. */
  acoes?: ReactNode;
}) {
  const { focus, salvar, remover } = useCopilotFocus(clientId, userId);
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [pipelineId, setPipelineId] = useState<string>('');
  const [stageIds, setStageIds] = useState<string[]>([]);
  const [alvo, setAlvo] = useState<string>(TODOS);

  const abrirEditor = () => {
    setTitle(focus?.title ?? '');
    setNote(focus?.note ?? '');
    setPipelineId(focus?.pipelineId ?? '');
    setStageIds(focus?.stageIds ?? []);
    setAlvo(focus?.targetUserId ?? TODOS);
    setEditando(true);
  };

  const gravar = async () => {
    if (!title.trim()) { toast.error('Dê um nome ao foco do dia'); return; }
    setSalvando(true);
    try {
      await salvar({
        title: title.trim(),
        note: note.trim() || null,
        pipelineId: pipelineId || null,
        stageIds,
        targetUserId: alvo === TODOS ? null : alvo,
        createdBy: userId ?? null,
      });
      toast.success('Foco do dia definido');
      setEditando(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao salvar o foco');
    } finally {
      setSalvando(false);
    }
  };

  const opcoesEtapa = (pipelineId
    ? stages.filter(s => s.pipelineId === pipelineId)
    : stages
  ).map(s => ({ value: s.id, label: s.name }));

  return (
    <>
      {focus ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-primary/40 bg-primary/5 px-3 py-2.5">
          <Target className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              Foco de hoje: {focus.title}
              {!focus.targetUserId && (
                <span className="ml-2 text-[11px] font-normal text-muted-foreground">(toda a conta)</span>
              )}
            </p>
            {focus.note && <FocusNote texto={focus.note} />}
          </div>
          {acoes}
          {aplicado ? (
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onLimpar}>
              <X className="h-3.5 w-3.5" /> Sair do foco
            </Button>
          ) : (
            <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => onAplicar(focus)}>
              Voltar ao foco
            </Button>
          )}
          {isManager && (
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={abrirEditor}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ) : (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {isManager && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={abrirEditor}>
              <Target className="h-4 w-4" /> Definir foco do dia
            </Button>
          )}
          {acoes}
        </div>
      )}

      <Dialog open={editando} onOpenChange={setEditando}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Foco do dia</DialogTitle>
            <DialogDescription>
              Onde o time deve atacar hoje. O Copiloto abre já neste recorte, e a pessoa pode sair
              dele quando quiser.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nome</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Waiting for 1st order" />
            </div>
            <div className="space-y-1">
              <Label>Para quem</Label>
              <Select value={alvo} onValueChange={setAlvo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Toda a conta</SelectItem>
                  {people.map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Funil</Label>
              <Select value={pipelineId || TODOS} onValueChange={v => { setPipelineId(v === TODOS ? '' : v); setStageIds([]); }}>
                <SelectTrigger><SelectValue placeholder="Todos os funis" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos os funis</SelectItem>
                  {pipelines.map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Etapas</Label>
              <MultiSelectFilter
                allLabel="Todas as etapas"
                options={opcoesEtapa}
                selected={stageIds}
                onChange={setStageIds}
              />
            </div>
            <div className="space-y-1">
              <Label>Recado (opcional)</Label>
              <Textarea value={note} onChange={e => setNote(e.target.value)} rows={2}
                placeholder="O que exatamente fazer nessas contas hoje" />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {focus && (
              <Button
                variant="ghost"
                className="text-destructive"
                onClick={async () => { await remover(focus.id); setEditando(false); toast.success('Foco removido'); }}
              >
                Remover foco
              </Button>
            )}
            <span className="flex gap-2">
              <Button variant="outline" onClick={() => setEditando(false)} disabled={salvando}>Cancelar</Button>
              <Button onClick={gravar} disabled={salvando} className="gap-2">
                {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
              </Button>
            </span>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
