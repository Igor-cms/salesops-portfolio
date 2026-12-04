// Atalho para o Pipedrive no topo da plataforma.
//
// O Pipedrive é a origem de boa parte do que a plataforma mostra (reuniões,
// atividades, negócios), e até aqui a ida até lá dependia de um favorito de cada
// um. Fica ao lado dos outros atalhos do topo, com o mesmo formato de ícone.
//
// O destino é a tela de login, e não uma conta específica: quem já tem sessão
// aberta é levado direto para o painel, e quem não tem entra por ali mesmo.
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const PIPEDRIVE_URL = 'https://app.pipedrive.com/auth/login';

/**
 * O "p" do Pipedrive, desenhado aqui em vez de importado: o lucide não tem a
 * marca, e um ícone genérico não dizia de que atalho se trata.
 *
 * Sem a cor verde da marca de propósito. O pedido foi usar as cores que a
 * plataforma já usa, e currentColor faz o traço herdar o mesmo tom dos outros
 * ícones do topo, tema claro e escuro incluídos.
 *
 * O contorno do bojo é vazado por fill-rule evenodd: dois círculos concêntricos
 * no mesmo path, e o miolo fica de fora por estar dentro de dois subcaminhos.
 */
function PipedriveMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <rect x="3.4" y="3" width="5.2" height="18.6" rx="0.6" />
      <path
        fillRule="evenodd"
        d="M13 2.6A6.9 6.9 0 1 1 13 16.4 6.9 6.9 0 1 1 13 2.6Z M13 6.7A2.8 2.8 0 1 0 13 12.3 2.8 2.8 0 1 0 13 6.7Z"
      />
    </svg>
  );
}

export function PipedriveButton() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon" className="h-9 w-9" asChild>
          <a
            href={PIPEDRIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir o Pipedrive"
          >
            <PipedriveMark className="h-4 w-4" />
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Pipedrive</TooltipContent>
    </Tooltip>
  );
}
