// Onboarding da página Projetos: aparece uma vez por usuário (localStorage,
// chave por user id; a mesma que apaga o "new" da sidebar é gravada pela
// página). Uma tela só, escaneável em 30 segundos: wizard de várias etapas
// para sete conceitos seria mais cerimônia que ajuda.
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  ListChecks, Plus, Target, TrendingUp, User, Users,
} from 'lucide-react';

const PASSOS = [
  {
    icon: Plus,
    titulo: 'Crie o projeto',
    texto: 'Nome, objetivo e prazos. Se ainda não vai começar, deixe como "Futuro". O radar existe justamente para nada se perder de vista.',
  },
  {
    icon: User,
    titulo: 'Defina UM responsável',
    texto: 'Projeto com dois donos não tem nenhum. O responsável não faz tudo, mas responde pelo andamento.',
  },
  {
    icon: Users,
    titulo: 'Envolva as pessoas e aloque tempo',
    texto: 'Na aba Equipe, diga quantas horas por dia ou por semana cada pessoa dedica. Alocação realista vale mais que otimista.',
  },
  {
    icon: ListChecks,
    titulo: 'Destrinche em atividades',
    texto: 'Atividades, subatividades e sub-subatividades com checklist. É cada caixinha marcada que enche o anel de progresso.',
  },
  {
    icon: TrendingUp,
    titulo: 'Acompanhe pelo semáforo',
    texto: 'Verde = no ritmo para o prazo; âmbar = atenção; vermelho = abaixo do ritmo. Atualize o status quando a realidade mudar. Pausar é melhor que abandonar em silêncio.',
  },
];

export function ProjectsOnboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" />
            Bem-vindo aos Projetos
          </DialogTitle>
          <DialogDescription>
            Um projeto é um <strong>esforço com tempo determinado para alcançar
            um objetivo</strong>. Esta página garante que as iniciativas
            importantes, inclusive as que ainda não começaram, não se percam
            de vista.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {PASSOS.map((p, i) => (
            <div key={p.titulo} className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <p.icon className="h-4 w-4 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium">{i + 1}. {p.titulo}</p>
                <p className="text-xs text-muted-foreground">{p.texto}</p>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button onClick={onClose} className="w-full sm:w-auto">Vamos lá</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
