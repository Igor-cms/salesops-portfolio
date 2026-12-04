import * as XLSX from 'xlsx';
import { Deal, Stage } from '@/types/pipeline';

const STATUS_LABELS: Record<string, string> = {
  open: 'Aberto',
  won: 'Ganho',
  lost: 'Perdido',
};

interface ExportOptions {
  deals: Deal[];
  stages: Stage[];
  pipelines: { id: string; name: string }[];
  /** Base name for the file (without extension). A date suffix is appended. */
  fileName?: string;
}

/**
 * Exporta a lista (já filtrada) de deals para um arquivo .xlsx.
 * Os valores são gravados como números para permitir soma/ordenação no Excel.
 */
export function exportDealsToExcel({
  deals,
  stages,
  pipelines,
  fileName = 'pipeline',
}: ExportOptions): void {
  const stageNameById = new Map(stages.map((s) => [s.id, s.name]));
  const pipelineNameById = new Map(pipelines.map((p) => [p.id, p.name]));

  const rows = deals.map((d) => ({
    'Título': d.title || '',
    'Empresa': d.organization_name || '',
    'Funil': (d.pipeline_id && pipelineNameById.get(d.pipeline_id)) || '',
    'Etapa': (d.stage_id && stageNameById.get(d.stage_id)) || '',
    'Valor': d.amount ?? 0,
    'Status': (d.status && STATUS_LABELS[d.status]) || d.status || '',
    'Fechamento previsto': d.expected_close_date
      ? new Date(d.expected_close_date + 'T12:00:00').toLocaleDateString('pt-BR')
      : '',
    'Contato': d.person_name || '',
    'E-mail do contato': d.person_email || '',
    'Telefone': d.person_phone || '',
    'Owner': d.owner_email || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Larguras de coluna aproximadas para leitura confortável
  worksheet['!cols'] = [
    { wch: 32 }, // Título
    { wch: 28 }, // Empresa
    { wch: 18 }, // Funil
    { wch: 20 }, // Etapa
    { wch: 14 }, // Valor
    { wch: 10 }, // Status
    { wch: 18 }, // Fechamento previsto
    { wch: 22 }, // Contato
    { wch: 26 }, // E-mail do contato
    { wch: 18 }, // Telefone
    { wch: 26 }, // Owner
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Deals');

  const dateSuffix = new Date().toISOString().split('T')[0];
  const safeName = fileName.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'pipeline';
  XLSX.writeFile(workbook, `${safeName}_${dateSuffix}.xlsx`);
}
