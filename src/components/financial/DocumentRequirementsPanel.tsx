import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2, XCircle, Clock, Upload, Building2, Users, ChevronDown, ChevronUp, FileSignature, MessageCircle } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { comprovanteMonths, isMonthlyDocLate, isNfLate, nfMonthsSince } from '@/lib/nfMonths';
import { openWhatsApp } from '@/lib/whatsapp';
import { toast } from 'sonner';
import { format, parseISO, isSameMonth, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { GenerateContractDialog } from './GenerateContractDialog';
import { EmployeeProfileDialog } from './EmployeeProfileDialog';

interface FinancialDocument {
  id: string;
  type: string;
  name: string;
  file_path: string;
  reference_month: string | null;
  user_id: string | null;
  client_id: string | null;
}

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
}

interface Client {
  id: string;
  name: string;
}

interface DocumentRequirement {
  id: string;
  entity_type: 'client' | 'employee';
  document_type: string;
  frequency: 'monthly' | 'once';
  is_active: boolean;
}

interface DocumentRequirementsPanelProps {
  documents: FinancialDocument[];
  profiles: Profile[];
  /** profile_id → data de entrada (ISO). Define quais competências de NF são
   *  esperadas de cada pessoa. */
  entryDates?: Record<string, string | null>;
  /** Abertura do PJ, quando posterior à entrada. Só a nota fiscal usa. */
  pjOpenDates?: Record<string, string | null>;
  /** Vínculo por profile_id. Nota fiscal só vale para 'pj'. */
  contractTypes?: Record<string, string | null>;
  /** Telefone por profile_id, para abrir a conversa direto no destinatário. */
  phones?: Record<string, string | null>;
  clients: Client[];
  requirements: DocumentRequirement[];
  onViewDocument?: (doc: FinancialDocument) => void;
  onUploadClick: (params: {
    type: string;
    entityType: 'client' | 'employee';
    entityId: string;
    month: Date;
  }) => void;
  /** A ficha da pessoa anexa documentos por dentro; sem isto o painel só
   *  atualizaria no próximo carregamento da página. */
  onDocumentsChanged?: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  nota_fiscal: 'NF',
  invoice: 'Invoice',
  comprovante_pagamento: 'Comprov.',
  contrato_trabalho: 'Contrato',
  seguro_estagio: 'Seguro',
};

// Ordem das colunas de documento na linha do funcionário. Fixa aqui, e não na
// ordem que o banco devolve os requisitos, porque a leitura é vertical: as
// colunas precisam ser as mesmas, na mesma sequência, em todas as linhas.
//
// A terceira posição aceita dois tipos: NF é assunto de PJ e seguro é de
// estagiário, e ninguém é os dois. Dividindo a mesma coluna, o alinhamento
// vertical se mantém em vez de abrir uma coluna vazia para metade das linhas.
const DOC_SLOTS: string[][] = [
  ['contrato_trabalho'],
  ['comprovante_pagamento'],
  ['nota_fiscal', 'seguro_estagio'],
];

const TYPE_FULL_LABELS: Record<string, string> = {
  nota_fiscal: 'Nota Fiscal',
  invoice: 'Invoice',
  comprovante_pagamento: 'Comprovante de Pagamento',
  contrato_trabalho: 'Contrato de Trabalho',
  seguro_estagio: 'Seguro contra acidentes pessoais (estágio)',
};

export function DocumentRequirementsPanel({
  documents,
  profiles,
  entryDates,
  pjOpenDates,
  contractTypes,
  phones,
  clients,
  requirements,
  onViewDocument,
  onUploadClick,
  onDocumentsChanged,
}: DocumentRequirementsPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState(() => startOfMonth(new Date()));
  const [clientsOpen, setClientsOpen] = useState(true);
  const [employeesOpen, setEmployeesOpen] = useState(true);
  const [contractTarget, setContractTarget] = useState<Profile | null>(null);
  const [profileTarget, setProfileTarget] = useState<Profile | null>(null);

  // Generate last 12 months for the selector
  const monthOptions = useMemo(() => {
    const months: Date[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(date);
    }
    return months;
  }, []);

  // Get active requirements by entity type
  const clientRequirements = requirements.filter(r => r.entity_type === 'client' && r.is_active);
  const employeeRequirements = requirements.filter(r => r.entity_type === 'employee' && r.is_active);

  // Find the document (if any) for given criteria
  const findDocument = (
    entityType: 'client' | 'employee',
    entityId: string,
    docType: string,
    frequency: 'monthly' | 'once'
  ): FinancialDocument | null => {
    const found = documents.find(doc => {
      const matchesType = doc.type === docType;
      const matchesEntity = entityType === 'client' 
        ? doc.client_id === entityId 
        : doc.user_id === entityId;
      
      if (!matchesType || !matchesEntity) return false;
      
      if (frequency === 'once') return true;
      
      if (!doc.reference_month) return false;
      return isSameMonth(parseISO(doc.reference_month), selectedMonth);
    });
    return found ?? null;
  };

  // Calculate client document status
  const clientStatus = useMemo(() => {
    return clients.map(client => {
      const docStatus = clientRequirements.map(req => {
        const file = findDocument('client', client.id, req.document_type, req.frequency);
        return {
          type: req.document_type,
          frequency: req.frequency,
          delivered: !!file,
          file,
        };
      });
      
      const deliveredCount = docStatus.filter(d => d.delivered).length;
      const totalCount = docStatus.length;
      
      return {
        client,
        docStatus,
        deliveredCount,
        totalCount,
        isComplete: deliveredCount === totalCount,
      };
    });
  }, [clients, clientRequirements, documents, selectedMonth]);

  // Competência selecionada, no formato que as regras de mês usam.
  const selectedKey = format(selectedMonth, 'yyyy-MM');
  // Documento mensal genérico (nem NF nem comprovante, que têm tratamento
  // próprio logo abaixo) segue o prazo antigo: dia 10 da própria competência.
  const monthlyDue = isMonthlyDocLate(selectedKey);

  // Nota fiscal é assunto de PJ. Sem vínculo PJ na ficha, a linha da pessoa nem
  // mostra NF — em vez de cobrar de estagiário (ou de quem a ficha ainda não
  // classificou) um documento que ele não emite.
  const isPj = (profileId: string) => contractTypes?.[profileId] === 'pj';
  // Seguro contra acidentes pessoais é obrigação de quem concede estágio
  // (art. 9º, IV, da Lei 11.788/2008), então só aparece para estagiário.
  const isEstagio = (profileId: string) => contractTypes?.[profileId] === 'estagio';

  // Competências de NF que a pessoa já deveria ter entregue e não entregou.
  // Olha TODOS os meses desde a entrada, não só o mês selecionado: a cobrança
  // por mensagem é sobre o que está em aberto, não sobre a tela.
  const missingNfMonths = (profileId: string): string[] => {
    if (!isPj(profileId)) return [];
    const entregues = new Set(
      documents
        .filter(
          (d) => d.user_id === profileId && d.type === 'nota_fiscal' && d.reference_month,
        )
        .map((d) => String(d.reference_month).slice(0, 7)),
    );
    return nfMonthsSince(
      entryDates?.[profileId] ?? null,
      new Date(),
      // Sem CNPJ não havia como emitir: quem abriu o PJ depois de entrar não
      // deve as notas dos meses anteriores à abertura.
      pjOpenDates?.[profileId] ?? null,
    )
      .filter((m) => isNfLate(m.key) && !entregues.has(m.key))
      .map((m) => m.key)
      .reverse(); // nfMonthsSince devolve do mais recente; no texto, cronológico lê melhor
  };

  // Colunas de documento: a ordem fixa, mais qualquer requisito cadastrado que
  // não esteja nela — para um tipo novo no banco não sumir da tela em silêncio.
  const employeeSlots = useMemo(() => {
    const jaNaOrdem = new Set(DOC_SLOTS.flat());
    const extras = employeeRequirements
      .map((r) => r.document_type)
      .filter((t) => !jaNaOrdem.has(t));
    return [...DOC_SLOTS, ...Array.from(new Set(extras)).map((t) => [t])];
  }, [employeeRequirements]);

  // Largura da coluna de nome pelo NOME MAIS LONGO da lista. Sem isso cada
  // linha começa os selos num ponto diferente e a leitura vertical se perde.
  // +2 de folga porque `ch` mede o dígito zero, e maiúscula costuma ser maior.
  // Teto de 26: sem ele, um e-mail longo de uma pessoa só esticava a coluna de
  // TODAS as linhas e empurrava os botões para fora do card. Passando disso, o
  // nome corta com reticências.
  const nameColCh = useMemo(
    () =>
      Math.min(
        26,
        Math.max(14, ...profiles.map((p) => (p.full_name || p.email).length)) + 2,
      ),
    [profiles],
  );

  // Competências de comprovante já vencidas e sem arquivo. O atraso aqui é do
  // ADMINISTRATIVO, não da pessoa — por isso marca na tela mas não gera
  // cobrança por mensagem, ao contrário da nota fiscal.
  const missingComprovanteMonths = (profileId: string): string[] => {
    const entregues = new Set(
      documents
        .filter(
          (d) =>
            d.user_id === profileId &&
            d.type === 'comprovante_pagamento' &&
            d.reference_month,
        )
        .map((d) => String(d.reference_month).slice(0, 7)),
    );
    return comprovanteMonths(entryDates?.[profileId] ?? null)
      // Prazo do comprovante é o dia 10 da própria competência — mais apertado
      // que o da nota fiscal, de propósito: a pendência aqui é do
      // administrativo, e o prazo curto é o que a torna visível dentro do mês.
      .filter((m) => isMonthlyDocLate(m.key) && !entregues.has(m.key))
      .map((m) => m.key)
      .reverse();
  };

  // Calculate employee document status
  const employeeStatus = useMemo(() => {
    return profiles.map(profile => {
      const docStatus = employeeRequirements
        // O comprovante deixou de depender do mês da tela: o selo agora responde
        // "está em dia?", contando de agosto/2026 até hoje. Filtrar pelo mês
        // selecionado sumiria com o selo sem mudar a resposta.
        // NF só existe na linha de quem é PJ; seguro, só na de estagiário.
        .filter(req => req.document_type !== 'nota_fiscal' || isPj(profile.id))
        .filter(req => req.document_type !== 'seguro_estagio' || isEstagio(profile.id))
        .map(req => {
          const file = findDocument('employee', profile.id, req.document_type, req.frequency);

          // NF no card responde "está em dia?", não "entregou no mês da tela".
          // A competência do mês corrente ainda não venceu, e mostrar relógio
          // para quem não deve nada contradizia a própria ficha, que já dizia
          // "tudo em dia". Por isso sempre há veredito: em dia ✓ ou atrasada ✗.
          if (req.document_type === 'nota_fiscal') {
            return {
              type: req.document_type,
              frequency: req.frequency,
              delivered: missingNfMonths(profile.id).length === 0,
              dueNow: true,
              file,
            };
          }

          // Mesma leitura para o comprovante: em dia ✓ ou atrasado ✗, contando
          // de agosto/2026 em diante. A diferença é de quem é a pendência —
          // aqui é do administrativo.
          if (req.document_type === 'comprovante_pagamento') {
            return {
              type: req.document_type,
              frequency: req.frequency,
              delivered: missingComprovanteMonths(profile.id).length === 0,
              dueNow: true,
              file,
            };
          }

          return {
            type: req.document_type,
            frequency: req.frequency,
            delivered: !!file,
            // Documento de entrega única (contrato) é cobrado sempre.
            dueNow: req.frequency === 'once' ? true : monthlyDue,
            file,
          };
        });

      const deliveredCount = docStatus.filter(d => d.delivered).length;
      // O que ainda não venceu fica fora do denominador; entregue antes da hora
      // continua contando a favor.
      const totalCount = docStatus.filter(d => d.dueNow || d.delivered).length;

      return {
        profile,
        docStatus,
        deliveredCount,
        totalCount,
        // Verde é "nada em aberto AGORA" — pendência futura não conta.
        isComplete: docStatus.every(d => d.delivered || !d.dueNow),
        hasAnyMissing: docStatus.some(d => !d.delivered),
      };
    });
    // contractTypes e entryDates entram porque a NF agora depende dos dois, e
    // eles chegam DEPOIS do primeiro render: sem isso o memo congelaria o
    // estado em que ninguém é PJ.
    // pjOpenDates entra pelo mesmo motivo: chega depois do primeiro render, e
    // sem ele o memo congelaria a cobrança de NF ignorando a abertura do PJ.
  }, [profiles, employeeRequirements, documents, selectedMonth, selectedKey, monthlyDue, contractTypes, entryDates, pjOpenDates]);


  const monthName = (key: string) =>
    format(parseISO(`${key}-01`), "MMMM 'de' yyyy", { locale: ptBR });

  /** Texto pronto para a cobrança das notas fiscais em aberto. */
  const buildNfRequestMessage = (profile: Profile, months: string[]): string => {
    const primeiroNome = (profile.full_name || profile.email).trim().split(/\s+/)[0];
    const lista = months.map((k) => `• ${monthName(k)}`).join('\n');
    const plural = months.length > 1 ? 'as notas fiscais' : 'a nota fiscal';
    return (
      `Oi, ${primeiroNome}! Tudo bem?\n\n` +
      `Estou passando para pedir ${plural} que ainda ${months.length > 1 ? 'faltam' : 'falta'} no sistema:\n\n` +
      `${lista}\n\n` +
      `Quando puder, é só anexar na plataforma, na sua Área Pessoal. ` +
      `Se já tiver emitido, basta subir o arquivo por lá.\n\n` +
      `Qualquer dúvida, me chama. Obrigado!`
    );
  };

  // Abre direto na conversa. Sem telefone cadastrado não abre nada: antes caía
  // no seletor de contato do WhatsApp, o que parecia um envio e era uma busca
  // manual — sem dizer que o que falta é preencher a ficha.
  const cobrarNfNoWhatsApp = (profile: Profile, months: string[]) => {
    const aberto = openWhatsApp(phones?.[profile.id], buildNfRequestMessage(profile, months));
    if (!aberto) {
      toast.error('Sem telefone cadastrado', {
        description: `Preencha o telefone de ${profile.full_name || profile.email} na ficha para cobrar pelo WhatsApp.`,
        action: { label: 'Abrir ficha', onClick: () => setProfileTarget(profile) },
      });
    }
  };

  // Overall stats
  const totalClientDocs = clientStatus.reduce((acc, c) => acc + c.totalCount, 0);
  const deliveredClientDocs = clientStatus.reduce((acc, c) => acc + c.deliveredCount, 0);
  const totalEmployeeDocs = employeeStatus.reduce((acc, e) => acc + e.totalCount, 0);
  const deliveredEmployeeDocs = employeeStatus.reduce((acc, e) => acc + e.deliveredCount, 0);
  
  const totalDocs = totalClientDocs + totalEmployeeDocs;
  const deliveredDocs = deliveredClientDocs + deliveredEmployeeDocs;
  const progressPercentage = totalDocs > 0 ? (deliveredDocs / totalDocs) * 100 : 0;

  const pendingClients = clientStatus.filter(c => !c.isComplete).length;
  const pendingEmployees = employeeStatus.filter(e => !e.isComplete).length;

  return (
    <div className="space-y-6">
      {/* Month Selector & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">Mês de referência:</span>
          <Select
            value={format(selectedMonth, 'yyyy-MM')}
            onValueChange={(value) => setSelectedMonth(parseISO(`${value}-01`))}
          >
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((month) => (
                <SelectItem key={format(month, 'yyyy-MM')} value={format(month, 'yyyy-MM')}>
                  {format(month, 'MMMM yyyy', { locale: ptBR })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-sm">
            <span className="font-medium">{deliveredDocs}</span>
            <span className="text-muted-foreground"> / {totalDocs} documentos</span>
          </div>
          <Progress value={progressPercentage} className="w-32" />
          <Badge variant={progressPercentage === 100 ? 'default' : 'secondary'}>
            {Math.round(progressPercentage)}%
          </Badge>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Clientes Pendentes</p>
                <p className="text-2xl font-bold">{pendingClients}</p>
              </div>
              <Building2 className="h-8 w-8 text-muted-foreground/50" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Funcionários Pendentes</p>
                <p className="text-2xl font-bold">{pendingEmployees}</p>
              </div>
              <Users className="h-8 w-8 text-muted-foreground/50" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Documentos Pendentes</p>
                <p className="text-2xl font-bold">{totalDocs - deliveredDocs}</p>
              </div>
              <XCircle className="h-8 w-8 text-destructive/50" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Employee Documents */}
      <Collapsible open={employeesOpen} onOpenChange={setEmployeesOpen}>
        <Card>
          <CardHeader className="pb-3">
            <CollapsibleTrigger className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                <CardTitle className="text-lg">Por funcionário</CardTitle>
                <Badge variant="outline">
                  {profiles.length - pendingEmployees}/{profiles.length} completos
                </Badge>
              </div>
              {employeesOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="pt-0">
              <div className="space-y-3">
                {employeeStatus.map(({ profile, docStatus, isComplete, hasAnyMissing }) => (
                  <div
                    key={profile.id}
                    className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                      isComplete ? 'bg-primary/5 border-primary/20' : 'bg-muted/30'
                    }`}
                  >
                    {/* Empilha em tela estreita. Lado a lado, a coluna de nome
                        somada aos selos tem largura mínima maior que o card e
                        empurrava os botões para fora da borda. */}
                    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                      {/* Só o nome abre a ficha: o resto da linha tem botões
                          (documento, enviar, gerar contrato) que não podem ser
                          engolidos por um clique de container. */}
                      <button
                        type="button"
                        onClick={() => setProfileTarget(profile)}
                        // A largura fixa da coluna só vale de sm para cima; em
                        // tela estreita o nome ocupa o que tem e corta.
                        className="min-w-0 truncate text-left font-medium underline-offset-2 hover:underline sm:shrink-0 sm:min-w-[var(--name-col)]"
                        style={{ '--name-col': `${nameColCh}ch` } as React.CSSProperties}
                        title="Abrir ficha administrativa"
                      >
                        {profile.full_name || profile.email}
                      </button>
                      {/* Uma coluna por tipo, sempre presente — mesmo vazia.
                          É o espaço reservado que mantém o alinhamento: sem
                          ele, quem não tem NF puxaria o resto para a esquerda
                          e cada linha começaria num ponto diferente. */}
                      {/* Sem gap de propósito: a largura do slot é que separa as
                          colunas em tela larga. Em tela estreita o slot vazio
                          tem largura zero e some, e o espaçamento vem do pr-3
                          do próprio selo. */}
                      <div className="flex flex-wrap items-center sm:flex-nowrap">
                        {employeeSlots.map((slotTypes) => {
                          const doc = docStatus.find((d) => slotTypes.includes(d.type));
                          return (
                            <div key={slotTypes.join('|')} className="shrink-0 sm:w-28">
                          {/* Selo é indicador, não atalho: o contrato entregue
                              virava link sublinhado e só ele, o que sugeria uma
                              ação que os outros tipos não tinham. Para abrir o
                              arquivo existe a ficha, no nome. */}
                          {!doc ? null : (
                            <div
                              key={doc.type}
                              className="flex items-center gap-1 pr-3 sm:pr-0"
                              title={(() => {
                                const base = `${TYPE_FULL_LABELS[doc.type]}${doc.frequency === 'once' ? ' (único)' : ''}`;
                                if (doc.type === 'nota_fiscal' || doc.type === 'comprovante_pagamento') {
                                  const atrasados =
                                    doc.type === 'nota_fiscal'
                                      ? missingNfMonths(profile.id)
                                      : missingComprovanteMonths(profile.id);
                                  if (atrasados.length === 0) return `${base} — em dia`;
                                  return `${base} — ${atrasados.length} em atraso: ${atrasados.join(', ')}`;
                                }
                                return `${base}${
                                  !doc.delivered && !doc.dueNow
                                    ? ' — no prazo, atrasa dia 10 da competência'
                                    : ''
                                }`;
                              })()}
                            >
                              {doc.delivered ? (
                                <CheckCircle2 className="h-4 w-4 text-primary" />
                              ) : doc.dueNow ? (
                                <XCircle className="h-4 w-4 text-destructive" />
                              ) : (
                                <Clock className="h-4 w-4 text-muted-foreground" />
                              )}
                              <span className="text-sm text-muted-foreground">
                                {TYPE_LABELS[doc.type]}
                              </span>
                            </div>
                          )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                      {hasAnyMissing &&
                        docStatus.some(d => d.type === 'contrato_trabalho' && !d.delivered) && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9"
                                onClick={() => setContractTarget(profile)}
                                aria-label="Gerar contrato"
                              >
                                <FileSignature className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Gerar contrato</TooltipContent>
                          </Tooltip>
                        )}

                      {/* Fora do hasAnyMissing de propósito: a NF em aberto pode
                          ser de um mês que não é o selecionado na tela. */}
                      {(() => {
                        const missingNf = missingNfMonths(profile.id);
                        if (missingNf.length === 0) return null;
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9"
                                onClick={() => cobrarNfNoWhatsApp(profile, missingNf)}
                                aria-label="Cobrar notas fiscais pelo WhatsApp"
                              >
                                <MessageCircle className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              Cobrar pelo WhatsApp{' '}
                              {missingNf.length > 1
                                ? `(${missingNf.length} notas fiscais em aberto)`
                                : '(1 nota fiscal em aberto)'}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })()}

                      {/* Enviar segue disponível para o que ainda não venceu: dá
                          para adiantar o comprovante sem esperar virar atraso. */}
                      {hasAnyMissing && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-9 w-9"
                              aria-label="Adicionar documento"
                              onClick={() => {
                                const pendingDoc = docStatus.find(d => !d.delivered);
                                if (pendingDoc) {
                                  onUploadClick({
                                    type: pendingDoc.type,
                                    entityType: 'employee',
                                    entityId: profile.id,
                                    month: selectedMonth,
                                  });
                                }
                              }}
                            >
                              <Upload className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Adicionar documento</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                ))}

                {profiles.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">
                    Nenhum funcionário cadastrado
                  </p>
                )}
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Client Documents */}
      <Collapsible open={clientsOpen} onOpenChange={setClientsOpen}>
        <Card>
          <CardHeader className="pb-3">
            <CollapsibleTrigger className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                <CardTitle className="text-lg">Por cliente</CardTitle>
                <Badge variant="outline">
                  {clients.length - pendingClients}/{clients.length} completos
                </Badge>
              </div>
              {clientsOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="pt-0">
              <div className="space-y-3">
                {clientStatus.map(({ client, docStatus, isComplete }) => (
                  <div
                    key={client.id}
                    className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                      isComplete ? 'bg-primary/5 border-primary/20' : 'bg-muted/30'
                    }`}
                  >
                    {/* Empilha em tela estreita. Lado a lado, a coluna de nome
                        somada aos selos tem largura mínima maior que o card e
                        empurrava os botões para fora da borda. */}
                    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                      <span className="min-w-0 truncate font-medium sm:min-w-32">{client.name}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        {docStatus.map((doc) => (
                          doc.delivered && doc.file && onViewDocument ? (
                            <button
                              key={doc.type}
                              type="button"
                              onClick={() => onViewDocument(doc.file!)}
                              className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-primary/10 transition-colors"
                              title={`Abrir ${doc.file.name}`}
                            >
                              <CheckCircle2 className="h-4 w-4 text-primary" />
                              <span className="text-sm text-primary underline underline-offset-2">
                                {TYPE_LABELS[doc.type]}
                              </span>
                            </button>
                          ) : (
                            <div
                              key={doc.type}
                              className="flex items-center gap-1"
                              title={TYPE_FULL_LABELS[doc.type]}
                            >
                              {doc.delivered ? (
                                <CheckCircle2 className="h-4 w-4 text-primary" />
                              ) : (
                                <XCircle className="h-4 w-4 text-destructive" />
                              )}
                              <span className="text-sm text-muted-foreground">
                                {TYPE_LABELS[doc.type]}
                              </span>
                            </div>
                          )
                        ))}
                      </div>
                    </div>
                    {!isComplete && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 self-start sm:self-auto"
                        onClick={() => {
                          const pendingDoc = docStatus.find(d => !d.delivered);
                          if (pendingDoc) {
                            onUploadClick({
                              type: pendingDoc.type,
                              entityType: 'client',
                              entityId: client.id,
                              month: selectedMonth,
                            });
                          }
                        }}
                      >
                        <Upload className="h-4 w-4 mr-1" />
                        Adicionar documento
                      </Button>
                    )}
                  </div>
                ))}

                {clients.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">
                    Nenhum cliente cadastrado
                  </p>
                )}
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <GenerateContractDialog
        open={contractTarget !== null}
        onOpenChange={(open) => !open && setContractTarget(null)}
        profileId={contractTarget?.id}
        defaultName={contractTarget?.full_name || contractTarget?.email || ''}
      />

      <EmployeeProfileDialog
        target={profileTarget}
        onOpenChange={(open) => !open && setProfileTarget(null)}
        onDocumentsChanged={onDocumentsChanged}
      />
    </div>
  );
}
