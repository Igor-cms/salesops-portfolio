// Criar/editar projeto. Os HelpCircle são a camada educativa: uma frase de
// gestão de projetos no ponto exato onde a decisão acontece, não um curso.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { HelpCircle, Loader2, Save } from 'lucide-react';
import {
  AREA_OPTIONS, PRIORITY_LABEL, STATUS_LABEL, useSaveProject,
  type Project, type ProjectPriority, type ProjectStatus, type TeamPerson,
} from '@/hooks/useProjectsHub';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project | null; // null = novo
  people: TeamPerson[];
}

/** Valor sentinela do Select para "sem responsável". No banco vira null. */
const SEM_RESPONSAVEL = '__sem__';

const VAZIO = {
  name: '', description: '', owner_user_id: '', status: 'futuro' as ProjectStatus,
  priority: 'indefinida' as ProjectPriority, area: '', start_date: '', due_date: '',
  estimated_days: '', notes: '', next_steps: '',
};

function Dica({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <HelpCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 hover:text-muted-foreground" />
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-xs">{text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Rótulo de altura fixa.
 *
 * Sem isto os campos saem desalinhados entre as colunas: o Label do shadcn usa
 * leading-none, então um rótulo com ícone de dica (14px) fica mais alto que um
 * de texto puro, e como cada célula do grid tem altura própria, o input abaixo
 * desce junto. h-5 iguala todos, com ou sem ícone.
 */
function CampoLabel({
  children, dica, opcional,
}: { children: React.ReactNode; dica?: string; opcional?: boolean }) {
  return (
    <Label className="flex h-5 items-center gap-1.5">
      {children}
      {opcional && <span className="text-xs font-normal text-muted-foreground">(opcional)</span>}
      {dica && <Dica text={dica} />}
    </Label>
  );
}

export function ProjectFormDialog({ open, onOpenChange, project, people }: Props) {
  const save = useSaveProject();
  const [form, setForm] = useState(VAZIO);

  useEffect(() => {
    if (!open) return;
    setForm(
      project
        ? {
            name: project.name,
            description: project.description ?? '',
            owner_user_id: project.owner_user_id ?? '',
            status: project.status,
            priority: project.priority,
            area: project.area ?? '',
            start_date: project.start_date ?? '',
            due_date: project.due_date ?? '',
            estimated_days: project.estimated_days != null ? String(project.estimated_days) : '',
            notes: project.notes ?? '',
            next_steps: project.next_steps ?? '',
          }
        // Sem pré-preencher responsável: projeto novo costuma entrar no radar
        // antes de existir dono, e sugerir quem está criando viraria uma
        // atribuição por descuido.
        : VAZIO,
    );
  }, [open, project]);

  const set = <K extends keyof typeof VAZIO>(key: K) => (value: string) =>
    setForm((p) => ({ ...p, [key]: value }));

  const submeter = async () => {
    if (!form.name.trim()) return toast.error('O projeto precisa de um nome.');
    if (form.start_date && form.due_date && form.due_date < form.start_date)
      return toast.error('O término não pode vir antes do início.');
    try {
      await save.mutateAsync({
        id: project?.id,
        name: form.name.trim(),
        description: form.description.trim() || null,
        owner_user_id: form.owner_user_id || null,
        status: form.status,
        priority: form.priority,
        area: form.area || null,
        start_date: form.start_date || null,
        due_date: form.due_date || null,
        estimated_days: form.estimated_days ? Number(form.estimated_days.replace(',', '.')) : null,
        notes: form.notes.trim() || null,
        next_steps: form.next_steps.trim() || null,
      });
      toast.success(project ? 'Projeto atualizado.' : '🚀 Projeto criado!');
      onOpenChange(false);
    } catch (e) {
      toast.error('Não foi possível salvar.', { description: (e as Error).message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>{project ? 'Editar projeto' : 'Novo projeto'}</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="space-y-1.5">
            <CampoLabel>Nome</CampoLabel>
            <Input
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
              placeholder="Ex.: Automatizar onboarding de clientes"
              maxLength={140}
            />
          </div>

          <div className="space-y-1.5">
            <CampoLabel dica="Um bom objetivo diz o que muda quando o projeto acaba. Se não dá para dizer quando ele termina, ainda não é um projeto, e sim rotina.">
              Descrição / objetivo
            </CampoLabel>
            <Textarea
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
              placeholder="O que este projeto entrega quando estiver pronto?"
              className="resize-none"
              rows={3}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <CampoLabel opcional dica="Uma pessoa, não um grupo: projeto com dois donos não tem nenhum. Pode ficar em branco enquanto o projeto está no radar; defina antes de ativar. Os envolvidos entram na aba Equipe.">
                Responsável principal
              </CampoLabel>
              <Select
                value={form.owner_user_id || SEM_RESPONSAVEL}
                onValueChange={(v) => set('owner_user_id')(v === SEM_RESPONSAVEL ? '' : v)}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {/* Sentinela: o Select do shadcn não aceita SelectItem com
                      valor vazio, e sem esta opção não haveria como LIMPAR um
                      responsável já escolhido. */}
                  <SelectItem value={SEM_RESPONSAVEL}>Ainda não definido</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <CampoLabel>Área</CampoLabel>
              <Select value={form.area || undefined} onValueChange={set('area')}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {AREA_OPTIONS.map((a) => (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <CampoLabel dica="Futuro = ainda não começou, mas está no radar. Pausar é melhor do que abandonar em silêncio: registra que a decisão foi consciente.">
                Status
              </CampoLabel>
              <Select value={form.status} onValueChange={(v) => set('status')(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <CampoLabel dica="Sem prioridade é uma resposta legítima: melhor deixar indefinida do que inventar uma urgência que ninguém combinou.">
                Prioridade
              </CampoLabel>
              <Select value={form.priority} onValueChange={(v) => set('priority')(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORITY_LABEL) as ProjectPriority[]).map((p) => (
                    <SelectItem key={p} value={p}>{PRIORITY_LABEL[p]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <CampoLabel opcional>Início previsto</CampoLabel>
              <Input type="date" value={form.start_date} onChange={(e) => set('start_date')(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <CampoLabel dica="Projeto é esforço com tempo determinado. Sem data de término, ele vira rotina, e o semáforo de ritmo fica sem régua para funcionar.">
                Término previsto
              </CampoLabel>
              <Input type="date" value={form.due_date} onChange={(e) => set('due_date')(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <CampoLabel opcional>Duração estimada (dias úteis)</CampoLabel>
              <Input
                inputMode="decimal"
                value={form.estimated_days}
                onChange={(e) => set('estimated_days')(e.target.value)}
                placeholder="Ex.: 10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <CampoLabel dica="Projeto sem próximo passo definido tende a parar. Escreva a próxima ação concreta, não a intenção.">
              Próximos passos
            </CampoLabel>
            <Textarea
              value={form.next_steps}
              onChange={(e) => set('next_steps')(e.target.value)}
              placeholder="Qual é a próxima ação concreta?"
              className="resize-none"
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <CampoLabel>Observações</CampoLabel>
            <Textarea
              value={form.notes}
              onChange={(e) => set('notes')(e.target.value)}
              placeholder="Contexto, decisões, links…"
              className="resize-none"
              rows={2}
            />
          </div>
        </div>

        <DialogFooter className="border-t px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button onClick={submeter} disabled={save.isPending}>
            {save.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            {project ? 'Salvar' : 'Criar projeto'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
