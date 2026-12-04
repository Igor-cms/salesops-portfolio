import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

// Formatação de datas do Copiloto:
// - próximas/recentes: "Hoje", "Amanhã", "Ontem",
//   "Próxima quarta-feira (12 de Junho)", "Última quarta-feira (10 de Junho)"
// - demais: "10 de Junho de 2020"

// Parse "2026-05-01" (ou ISO com hora) como data LOCAL — evita shift de fuso.
function parseLocal(dateStr: string): Date | null {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function formatCopilotDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const d = parseLocal(dateStr);
  if (!d) return dateStr;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((d.getTime() - today.getTime()) / 86400000);

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Amanhã';
  if (diffDays === -1) return 'Ontem';

  const month = cap(format(d, 'MMMM', { locale: ptBR }));
  const shortDate = `${format(d, 'd')} de ${month}`;

  // Dentro de ~1 semana: dia da semana + (data). Sábado/domingo são masculinos.
  const dow = d.getDay();
  const masc = dow === 0 || dow === 6;
  const weekday = format(d, 'EEEE', { locale: ptBR });
  if (diffDays >= 2 && diffDays <= 7) return `${masc ? 'Próximo' : 'Próxima'} ${weekday} (${shortDate})`;
  if (diffDays <= -2 && diffDays >= -7) return `${masc ? 'Último' : 'Última'} ${weekday} (${shortDate})`;

  return `${shortDate} de ${format(d, 'yyyy')}`;
}
