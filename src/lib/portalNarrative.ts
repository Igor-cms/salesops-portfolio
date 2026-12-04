// Formatos de texto dos blocos narrativos do Account Portal. São textareas
// simples (nada de JSON na mão) e o parse mora aqui, longe dos componentes.

export interface NarrativeItem {
  title: string;
  detail: string | null;
}

/**
 * "O que funcionou" / "o que não funcionou": um item por linha, no formato
 *   Título | detalhe
 * O detalhe é opcional. Linhas vazias são ignoradas.
 */
export function parseNarrativeItems(text: string | null | undefined): NarrativeItem[] {
  if (!text) return [];
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('|');
      if (i === -1) return { title: line, detail: null };
      return { title: line.slice(0, i).trim(), detail: line.slice(i + 1).trim() || null };
    });
}

export interface PlanCard {
  title: string;
  why: string | null;
  items: string[];
  impact: string | null;
}

/**
 * Plano: um cartão por bloco "## Título", com
 *   why: o que isso resolve
 *   - item de ação
 *   impact: efeito esperado
 */
export function parsePlanCards(text: string | null | undefined): PlanCard[] {
  if (!text) return [];
  const cards: PlanCard[] = [];
  let current: PlanCard | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      if (current) cards.push(current);
      current = { title: line.slice(3).trim(), why: null, items: [], impact: null };
      continue;
    }
    if (!current) continue;
    const lower = line.toLowerCase();
    if (lower.startsWith('why:')) {
      current.why = line.slice(4).trim();
    } else if (lower.startsWith('impact:')) {
      current.impact = line.slice(7).trim();
    } else if (line.startsWith('- ')) {
      current.items.push(line.slice(2).trim());
    }
  }
  if (current) cards.push(current);
  return cards;
}

/** Moeda curta para os blocos do portal (o portal é em inglês/EN-US). */
export function formatMoneyShort(value: number, currency = 'EUR'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}
