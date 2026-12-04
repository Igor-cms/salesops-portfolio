import { jsPDF } from 'jspdf';
import { buildContract, ROLE_LABELS, TYPE_LABELS, type ContractFields } from './contractTemplates';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 20;
const MARGIN_TOP = 22;
const MARGIN_BOTTOM = 22;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

export function generateContractPdf(fields: ContractFields): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const blocks = buildContract(fields);
  let y = MARGIN_TOP;

  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE_H - MARGIN_BOTTOM) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  };

  const writeLines = (text: string, opts: { size: number; style: 'normal' | 'bold'; indent?: number; align?: 'left' | 'center' | 'justify'; gap: number }) => {
    doc.setFont('helvetica', opts.style);
    doc.setFontSize(opts.size);
    const indent = opts.indent ?? 0;
    const width = CONTENT_W - indent;
    const lines: string[] = doc.splitTextToSize(text, width);
    const lineHeight = opts.size * 0.5;
    lines.forEach((line) => {
      ensureSpace(lineHeight);
      if (opts.align === 'center') {
        doc.text(line, PAGE_W / 2, y, { align: 'center' });
      } else {
        doc.text(line, MARGIN_X + indent, y);
      }
      y += lineHeight;
    });
    y += opts.gap;
  };

  blocks.forEach((block) => {
    switch (block.kind) {
      case 'pagebreak':
        // Anexo começa em página própria: ele é assinado à parte e costuma
        // circular sozinho entre a empresa e a instituição de ensino.
        doc.addPage();
        y = MARGIN_TOP;
        break;
      case 'title':
        writeLines(block.text, { size: 13, style: 'bold', align: 'center', gap: 5 });
        break;
      case 'heading':
        ensureSpace(12);
        writeLines(block.text, { size: 11, style: 'bold', gap: 2.5 });
        break;
      case 'item':
        writeLines(block.text, { size: 10, style: 'normal', indent: 6, gap: 1.8 });
        break;
      default:
        writeLines(block.text, { size: 10, style: 'normal', gap: 2.5 });
    }
  });

  // Blocos de assinatura. Estágio se firma entre TRÊS partes (Lei 11.788/2008,
  // art. 3º, II), então ganha uma coluna a mais.
  const signers: { name: string; role: string }[] =
    fields.contractType === 'estagio'
      ? [
          { name: 'SalesOps Demo Ltda.', role: 'UNIDADE CONCEDENTE' },
          { name: fields.estagio?.instituicaoNome || '', role: 'INSTITUIÇÃO DE ENSINO' },
          { name: fields.contratadaNome, role: 'ESTAGIÁRIO(A)' },
        ]
      : [
          { name: fields.contratadaNome, role: 'CONTRATADA' },
          { name: 'SalesOps Demo Ltda.', role: 'CONTRATANTE' },
        ];

  ensureSpace(64);
  // Respiro entre o fim do texto e as linhas de assinatura.
  y += 22;
  const colW = CONTENT_W / signers.length;
  // Três colunas em A4 não comportam a linha de 60mm das duas.
  const lineHalf = Math.min(30, colW / 2 - 4);

  doc.setDrawColor(0);
  signers.forEach((_, i) => {
    const center = MARGIN_X + colW * i + colW / 2;
    doc.line(center - lineHalf, y, center + lineHalf, y);
  });
  y += 6;

  const nameSize = signers.length > 2 ? 9 : 10;
  const roleSize = signers.length > 2 ? 8 : 9;
  const nameLineH = nameSize * 0.5; // mesma proporção usada no corpo do texto

  // A quebra do nome é calculada AQUI, e não delegada ao maxWidth do doc.text:
  // com maxWidth o jsPDF quebra a linha por conta e o cargo, desenhado numa
  // posição fixa logo abaixo, ficava por cima da segunda linha — era o que
  // acontecia com "PUC Minas, Unidade Praça da Liberdade".
  // splitTextToSize mede com a fonte corrente, então o setFont vem antes.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(nameSize);
  const nameLines = signers.map((s) => doc.splitTextToSize(s.name, colW - 6) as string[]);
  const maxNameLines = Math.max(...nameLines.map((l) => l.length));

  signers.forEach((signer, i) => {
    const center = MARGIN_X + colW * i + colW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(nameSize);
    nameLines[i].forEach((line, li) => {
      doc.text(line, center, y + li * nameLineH, { align: 'center' });
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(roleSize);
    // Todos os cargos na MESMA altura, definida pelo nome mais alto: assim os
    // rótulos das três colunas continuam alinhados entre si.
    doc.text(signer.role, center, y + maxNameLines * nameLineH + 2.5, { align: 'center' });
  });
  y += maxNameLines * nameLineH + 12;

  // Testemunhas: só no PJ. O art. 784, III do CPC exige a assinatura de duas
  // para o contrato ser título executivo extrajudicial — sem os campos, a
  // cláusula que afirma isso não se sustenta. O estágio não depende disso.
  if (fields.contractType !== 'estagio') {
    ensureSpace(38);
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('TESTEMUNHAS:', MARGIN_X, y);
    y += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (let i = 1; i <= 2; i++) {
      doc.text(`${i}. Nome: ______________________________________`, MARGIN_X, y);
      doc.text('CPF: ____________________', MARGIN_X + CONTENT_W - 45, y);
      y += 5;
      doc.text('Assinatura: _________________________________', MARGIN_X, y);
      y += 9;
    }
  }

  // Rodapé com numeração
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`${i} / ${total}`, PAGE_W - MARGIN_X, PAGE_H - 12, { align: 'right' });
    doc.setTextColor(0);
  }

  return doc;
}

export function contractFileName(fields: ContractFields): string {
  const slug = fields.contratadaNome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Contrato_SALESOPS_${ROLE_LABELS[fields.role]}_${TYPE_LABELS[fields.contractType]}_${slug || 'contratada'}.pdf`;
}
