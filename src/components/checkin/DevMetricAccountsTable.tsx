// Tabela de leads validados por conta, usada nas três telas que mostram as
// métricas do dev (check-out, painel de configuração e card da Reunião Diária).
//
// Por que tabela e não as linhas nome/valor das outras métricas: aqui cada
// conta carrega vários números e a leitura só funciona em colunas alinhadas.
// Espremer isso em "Summit · estoque 1156 · 23" não comunica nada.
//
// A conta FECHA na tela: Bot + Rotação + Manual + Outros = Validados. A coluna
// "Outros" (Reaproveitamento, Reactivation, origem em branco) só aparece quando
// alguma conta tem valor ali — em ~3 de cada 4 dias ela é zero, e uma coluna
// permanentemente zerada seria só ruído. Sem essa gaveta, porém, a soma não
// bateria nos dias em que essas origens aparecem.
//
// Hierarquia por PESO e SEPARAÇÃO, não por contraste: número apagado em corpo
// pequeno simplesmente não se lê. Validados/meta vem em negrito e com cor de
// status (é o que se cobra no dia), as origens em peso normal, e o estoque —
// que é contexto, não desempenho — se distingue por uma divisória à esquerda,
// mantendo a mesma legibilidade dos demais.
import type { LeadAccountVM } from '@/lib/devMetricSources';

const num = (n: number) => n.toLocaleString('pt-BR');

export function DevMetricAccountsTable({ accounts }: { accounts: LeadAccountVM[] }) {
  if (!accounts || accounts.length === 0) return null;

  const temOutros = accounts.some((c) => c.outros > 0);

  return (
    <div className="mt-2 overflow-x-auto border-t pt-2">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="pb-1 text-left font-medium">Conta</th>
            <th
              className="pb-1 pl-3 text-right font-medium"
              title="Todo lead que a conta consumiu no dia, contra a meta diária"
            >
              Validados
            </th>
            <th className="pb-1 pl-3 text-right font-medium" title="Origem Bot - NEW">
              Bot
            </th>
            <th className="pb-1 pl-3 text-right font-medium" title="Origem Rotação">
              Rotação
            </th>
            <th className="pb-1 pl-3 text-right font-medium" title="Origem Manual">
              Manual
            </th>
            {temOutros && (
              <th
                className="pb-1 pl-3 text-right font-medium"
                title="Reaproveitamento, Reactivation ou origem em branco"
              >
                Outros
              </th>
            )}
            <th
              className="border-l border-border/60 pb-1 pl-3 text-right font-medium"
              title="Leads já elegíveis que esta conta ainda não usou"
            >
              Estoque
            </th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((c) => {
            const bateu = c.meta > 0 && c.validados >= c.meta;
            return (
              <tr key={c.conta} className="border-t border-border/40">
                <td className="py-1.5 pr-2 font-medium">{c.conta}</td>
                <td className="py-1.5 pl-3 text-right tabular-nums">
                  <span className={`font-semibold ${bateu ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {num(c.validados)}
                  </span>
                  {c.meta > 0 && <span className="text-muted-foreground">/{num(c.meta)}</span>}
                </td>
                <td className="py-1.5 pl-3 text-right tabular-nums">{num(c.bot)}</td>
                <td className="py-1.5 pl-3 text-right tabular-nums">{num(c.rotacao)}</td>
                <td className="py-1.5 pl-3 text-right tabular-nums">{num(c.manual)}</td>
                {temOutros && (
                  <td className="py-1.5 pl-3 text-right tabular-nums">{num(c.outros)}</td>
                )}
                <td className="border-l border-border/60 py-1.5 pl-3 text-right tabular-nums">
                  {num(c.estoque)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
