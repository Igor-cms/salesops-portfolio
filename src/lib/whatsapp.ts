// Link de conversa do WhatsApp a partir do telefone cadastrado na ficha.
//
// Vive aqui porque três telas montam esse link: a cobrança de nota fiscal no
// painel de pendências, o pedido de dados no gerador de contrato e a ficha da
// pessoa. Se cada uma normalizasse o número por conta, uma delas erraria.

/**
 * Devolve só os dígitos, com DDI, no formato que o wa.me espera.
 *
 * A decisão é pelo COMPRIMENTO, não pelo prefixo: 10 ou 11 dígitos é número
 * nacional sem DDI e ganha o 55; 12 ou 13 já vem com DDI. Olhar só o prefixo
 * quebraria com o DDD 55 (Santa Maria/RS), que seria confundido com o país.
 */
export function toWhatsAppNumber(raw?: string | null): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length === 12 || digits.length === 13) return digits;
  return null;
}

/**
 * Link do WhatsApp com o texto pronto, ou null quando não há telefone válido.
 *
 * Já caiu no `wa.me` sem número nesse caso, o que abre o seletor de contato do
 * WhatsApp. Parecia melhor do que não fazer nada, mas na prática o clique
 * prometia enviar e entregava uma busca manual — sem dizer que o cadastro
 * estava vazio, que é o que precisa ser resolvido.
 */
export function whatsAppLink(phone: string | null | undefined, text: string): string | null {
  const num = toWhatsAppNumber(phone);
  return num ? `https://wa.me/${num}?text=${encodeURIComponent(text)}` : null;
}

/**
 * Abre a conversa numa aba nova, por clique num link de verdade.
 *
 * Duas escolhas aqui vieram de um erro real (ERR_BLOCKED_BY_RESPONSE ao abrir
 * o api.whatsapp.com):
 *
 * - sem `noreferrer`: com ele o navegador não manda o cabeçalho Referer, e o
 *   destino recusa a navegação. `noopener` fica, que é o que impede a página
 *   aberta de mexer nesta;
 * - âncora clicada em vez de `window.open`: uma navegação disparada por link
 *   é tratada como navegação normal, enquanto `window.open` também esbarra em
 *   bloqueador de pop-up.
 */
export function openWhatsApp(phone: string | null | undefined, text: string): boolean {
  const href = whatsAppLink(phone, text);
  if (!href) return false; // quem chama avisa que falta telefone

  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}
