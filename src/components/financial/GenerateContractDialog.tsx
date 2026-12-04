import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { FileSignature, Briefcase, Code2, Download, Copy, Save, Loader2, MessageCircle } from 'lucide-react';
import { openWhatsApp, toWhatsAppNumber } from '@/lib/whatsapp';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { ROLE_LABELS, TYPE_LABELS, type ContractFields, type ContractRole, type ContractType, type EstagioModalidade } from '@/lib/contracts/contractTemplates';
import { contractFileName, generateContractPdf } from '@/lib/contracts/generateContractPdf';
import { type FinancialDatabase } from './financialDatabase';

interface GenerateContractDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName?: string;
  profileId?: string;
}

const schema = z.object({
  contratadaNome: z.string().trim().min(3, 'Informe o nome/razão social').max(200, 'Máximo de 200 caracteres'),
  contratadaCnpj: z.string().trim().min(11, 'Informe o CNPJ').max(20, 'CNPJ inválido'),
  contratadaEndereco: z.string().trim().min(10, 'Informe o endereço completo').max(300, 'Máximo de 300 caracteres'),
  valorMensal: z.number({ invalid_type_error: 'Informe o valor mensal' }).positive('Valor deve ser maior que zero').max(1_000_000, 'Valor muito alto'),
  dataInicio: z.string().optional(),
  cidadeAssinatura: z.string().trim().min(2, 'Informe a cidade').max(100),
  dataAssinatura: z.string().min(10, 'Informe a data de assinatura'),
});

/** Campos do Termo de Compromisso de Estágio, vazios por padrão. */
const emptyEstagio = {
  modalidade: 'nao_obrigatorio' as EstagioModalidade,
  instituicaoNome: '',
  instituicaoCnpj: '',
  instituicaoEndereco: '',
  curso: '',
  matricula: '',
  supervisorNome: '',
  supervisorCargo: '',
  // A lei exige formação OU experiência na área do curso; a descrição disso é o
  // que sustenta a indicação do supervisor.
  supervisorExperiencia: '',
  professorOrientador: '',
  jornadaDiaria: '6',
  jornadaSemanal: '30',
  // Volta como rubrica própria: a Lei do Estágio trata bolsa e
  // auxílio-transporte como duas obrigações separadas, e embutir um no outro
  // era o item de maior risco isolado do documento.
  auxilioTransporte: '',
  periodicidadeBolsa: 'mensal' as 'mensal' | 'trimestral',
  seguradora: '',
  apolice: '',
};

interface ContractDraftRow {
  role: string | null;
  contract_type: string | null;
  data_inicio: string | null;
  data_assinatura: string | null;
  contratada_nome: string | null;
  contratada_cnpj: string | null;
  contratada_endereco: string | null;
  telefone: string | null;
  valor_mensal: number | string | null;
  cidade_assinatura: string | null;
  estagio: Partial<typeof emptyEstagio> | null;
}

interface ProfilePhoneRow {
  phone: string | null;
}

const db = supabase as unknown as FinancialDatabase;

const todayIso = () => new Date().toISOString().slice(0, 10);

function formatIsoToBr(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function parseBrToIso(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 8) return null;
  const d = digits.slice(0, 2);
  const m = digits.slice(2, 4);
  const y = digits.slice(4, 8);
  const date = new Date(`${y}-${m}-${d}T00:00:00`);
  if (isNaN(date.getTime())) return null;
  if (date.getDate() !== Number(d) || date.getMonth() + 1 !== Number(m) || date.getFullYear() !== Number(y)) return null;
  return `${y}-${m}-${d}`;
}

function maskDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

export function GenerateContractDialog({ open, onOpenChange, defaultName, profileId }: GenerateContractDialogProps) {
  const [role, setRole] = useState<ContractRole | null>(null);
  const [contractType, setContractType] = useState<ContractType>('pj');
  const [form, setForm] = useState({
    contratadaNome: '',
    contratadaCnpj: '',
    contratadaEndereco: '',
    telefone: '',
    valorMensal: '',
    dataInicio: '',
    cidadeAssinatura: 'Belo Horizonte',
    dataAssinatura: todayIso(),
  });
  const [estagio, setEstagio] = useState(emptyEstagio);
  const [dataInicioDisplay, setDataInicioDisplay] = useState('');
  const [dataAssinaturaDisplay, setDataAssinaturaDisplay] = useState(formatIsoToBr(todayIso()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const reset = () => {
      setRole(null);
      setContractType('pj');
      setErrors({});
      setForm({
        contratadaNome: defaultName ?? '',
        contratadaCnpj: '',
        contratadaEndereco: '',
        telefone: '',
        valorMensal: '',
        dataInicio: '',
        cidadeAssinatura: 'Belo Horizonte',
        dataAssinatura: todayIso(),
      });
      setEstagio(emptyEstagio);
      setDataInicioDisplay('');
      setDataAssinaturaDisplay(formatIsoToBr(todayIso()));
    };

    reset();

    if (!profileId) return;

    setIsLoading(true);
    (async () => {
      // O telefone do cadastro entra como base; o da ficha, quando existe,
      // sobrescreve. Buscar os dois juntos evita um segundo render.
      const [draftRes, profileRes] = await Promise.all([
        db.from<ContractDraftRow>('contract_drafts').select('*').eq('profile_id', profileId).maybeSingle(),
        // Via cast: profiles.phone ainda não está no types.ts gerado.
        db.from<ProfilePhoneRow>('profiles').select('phone').eq('id', profileId).maybeSingle(),
      ]);

      if (cancelled) return;
      setIsLoading(false);

      const { data, error } = draftRes;
      const phoneCadastro = profileRes.data?.phone || '';

      // Sem rascunho, ainda assim aproveita o telefone do cadastro.
      if (error || !data) {
        if (phoneCadastro) setForm((prev) => ({ ...prev, telefone: phoneCadastro }));
        return;
      }

      if (data.role === 'comercial' || data.role === 'tech') setRole(data.role);
      if (data.contract_type === 'pj' || data.contract_type === 'estagio') setContractType(data.contract_type);

      const dataInicio = data.data_inicio || '';
      const dataAssinatura = data.data_assinatura || todayIso();
      setForm({
        contratadaNome: data.contratada_nome || defaultName || '',
        contratadaCnpj: data.contratada_cnpj || '',
        contratadaEndereco: data.contratada_endereco || '',
        telefone: data.telefone || phoneCadastro,
        valorMensal: data.valor_mensal != null ? String(data.valor_mensal) : '',
        dataInicio,
        cidadeAssinatura: data.cidade_assinatura || 'Belo Horizonte',
        dataAssinatura,
      });
      // O rascunho guarda os campos de estágio num JSONB só; mesclar com o
      // vazio evita quebrar quando a coluna vier nula ou incompleta.
      // Rascunho antigo ainda traz dataTermino e auxilioTransporte no JSONB.
      // Eles entram no objeto pelo spread, mas ninguém mais os lê: o formulário
      // não tem campo e o template não usa. Ficam como resíduo inofensivo até o
      // próximo salvamento sobrescrever a coluna.
      const est = { ...emptyEstagio, ...(data.estagio ?? {}) };
      setEstagio(est);
      setDataInicioDisplay(formatIsoToBr(dataInicio));
      setDataAssinaturaDisplay(formatIsoToBr(dataAssinatura));
    })();

    return () => {
      cancelled = true;
    };
  }, [open, defaultName, profileId]);

  const saveDraft = async (silent = false) => {
    if (!profileId) {
      if (!silent) toast({ title: 'Não foi possível salvar', description: 'Funcionário não identificado.', variant: 'destructive' });
      return false;
    }
    setIsSaving(true);
    const valor = form.valorMensal === '' ? null : Number(String(form.valorMensal).replace(',', '.'));
    const { error } = await db.from<ContractDraftRow>('contract_drafts').upsert(
      {
        profile_id: profileId,
        role,
        contract_type: contractType,
        contratada_nome: form.contratadaNome.trim() || null,
        contratada_cnpj: form.contratadaCnpj.trim() || null,
        contratada_endereco: form.contratadaEndereco.trim() || null,
        telefone: form.telefone.trim() || null,
        valor_mensal: valor != null && !isNaN(valor) ? valor : null,
        data_inicio: form.dataInicio || null,
        data_assinatura: form.dataAssinatura || null,
        cidade_assinatura: form.cidadeAssinatura.trim() || null,
        estagio: contractType === 'estagio' ? estagio : null,
      },
      { onConflict: 'profile_id' }
    );
    setIsSaving(false);
    if (error) {
      if (!silent) toast({ title: 'Erro ao salvar', description: error.message, variant: 'destructive' });
      return false;
    }
    if (!silent) toast({ title: 'Dados salvos', description: 'As informações do contrato foram salvas para este funcionário.' });
    return true;
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleDateChange = (key: 'dataInicio' | 'dataAssinatura', setDisplay: React.Dispatch<React.SetStateAction<string>>) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const masked = maskDate(e.target.value);
      setDisplay(masked);
      const iso = parseBrToIso(masked);
      setForm((prev) => ({ ...prev, [key]: iso || '' }));
    };

  const handleDateBlur = (key: 'dataInicio' | 'dataAssinatura', setDisplay: React.Dispatch<React.SetStateAction<string>>) => () => {
    const iso = form[key];
    if (iso && parseBrToIso(formatIsoToBr(iso))) {
      setDisplay(formatIsoToBr(iso));
    }
  };

  const isEstagio = contractType === 'estagio';

  const roleOptions = useMemo(
    () => [
      { value: 'comercial' as const, label: 'Comercial', description: 'Prospecção, vendas e consultoria comercial', icon: Briefcase },
      { value: 'tech' as const, label: 'Tech', description: 'Desenvolvimento, manutenção e entregas técnicas', icon: Code2 },
    ],
    []
  );

  const handleGenerate = () => {
    const parsed = schema.safeParse({
      ...form,
      valorMensal: form.valorMensal === '' ? NaN : Number(String(form.valorMensal).replace(',', '.')),
      dataInicio: form.dataInicio || undefined,
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      Object.entries(parsed.error.flatten().fieldErrors).forEach(([key, value]) => {
        if (value?.[0]) fieldErrors[key] = value[0];
      });
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    try {
      const fields = {
        ...parsed.data,
        role: role!,
        contractType,
        estagio:
          contractType === 'estagio'
            ? {
                ...estagio,
                jornadaDiaria: Number(estagio.jornadaDiaria) || 0,
                jornadaSemanal: Number(estagio.jornadaSemanal) || 0,
                auxilioTransporte:
                  Number(String(estagio.auxilioTransporte).replace(',', '.')) || 0,
              }
            : undefined,
      } as ContractFields;

      // Campo vazio não impede gerar — vira linha de preenchimento no PDF —,
      // mas avisa, porque a falta deles é o que descaracteriza o estágio.
      if (contractType === 'estagio') {
        const faltando = [
          !estagio.instituicaoNome.trim() && 'instituição de ensino',
          !estagio.curso.trim() && 'curso',
          !estagio.matricula.trim() && 'matrícula',
          // O art. 9º, III da Lei 11.788/2008 exige supervisor nas DUAS
          // modalidades — não é requisito só do estágio obrigatório.
          !estagio.supervisorNome.trim() && 'supervisor',
        ].filter(Boolean);
        if (faltando.length > 0) {
          toast({
            title: 'Termo gerado com lacunas',
            description: `Ficou em branco: ${faltando.join(', ')}. A Lei 11.788/2008 exige esses dados — preencha antes de assinar.`,
          });
        }
      }
      const doc = generateContractPdf(fields);
      doc.save(contractFileName(fields));
      void saveDraft(true);
      toast({ title: 'Contrato gerado', description: 'O PDF foi baixado. Envie para assinatura e depois faça o upload da via assinada.' });
      onOpenChange(false);
    } catch (err) {
      toast({ title: 'Erro ao gerar contrato', description: 'Não foi possível gerar o PDF.', variant: 'destructive' });
    }
  };

  /** Monta o pedido dos dados que faltam, ou null se não falta nada. */
  const missingFieldsMessage = (): string | null => {
    const labels: { label: string; filled: boolean }[] = [
      { label: isEstagio ? 'Nome completo' : 'Nome / razão social da contratada', filled: !!form.contratadaNome.trim() },
      { label: isEstagio ? 'CPF' : 'CNPJ', filled: !!form.contratadaCnpj.trim() },
      { label: 'Endereço completo', filled: !!form.contratadaEndereco.trim() },
      { label: isEstagio ? 'Valor da bolsa (R$)' : 'Valor mensal (R$)', filled: !!form.valorMensal.trim() },
      { label: 'Cidade da assinatura', filled: !!form.cidadeAssinatura.trim() },
      { label: 'Data da assinatura', filled: !!form.dataAssinatura.trim() },
      // Os dados de estágio vêm da pessoa e da faculdade, então entram na mesma
      // lista — é justamente o que o admin não tem como preencher sozinho.
      ...(isEstagio
        ? [
            { label: 'Instituição de ensino', filled: !!estagio.instituicaoNome.trim() },
            { label: 'Curso', filled: !!estagio.curso.trim() },
            { label: 'Número de matrícula', filled: !!estagio.matricula.trim() },
            // O acompanhamento pela instituição (art. 3º, §1º) vale para as
            // duas modalidades, então o orientador é pedido sempre.
            { label: 'Professor(a) orientador(a)', filled: !!estagio.professorOrientador.trim() },
          ]
        : []),
    ];

    const empty = labels.filter((l) => !l.filled);
    if (empty.length === 0) return null;

    const roleLabel = role ? ROLE_LABELS[role] : '—';
    const typeLabel = TYPE_LABELS[contractType];
    const nome = form.contratadaNome.trim().split(/\s+/)[0];
    const saudacao = nome ? `Oi, ${nome}!` : 'Oi!';
    const missingList = empty.map(({ label }) => `• ${label}`).join('\n');
    return (
      `${saudacao} Para gerar o ${isEstagio ? 'termo de estágio' : 'contrato'} (${roleLabel} / ${typeLabel}), ` +
      `preciso que você me envie os seguintes dados:\n\n${missingList}\n\n` +
      `Assim que receber, já gero o PDF para assinatura.`
    );
  };

  const handleCopyMissingFields = async () => {
    const message = missingFieldsMessage();
    if (!message) {
      toast({ title: 'Tudo certo', description: 'Todos os campos obrigatórios já estão preenchidos.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      toast({ title: 'Mensagem copiada', description: 'Cole no WhatsApp ou email para solicitar os dados faltantes.' });
    } catch {
      toast({ title: 'Erro ao copiar', description: 'Não foi possível acessar a área de transferência.', variant: 'destructive' });
    }
  };

  const handleAskMissingFieldsOnWhatsApp = () => {
    const message = missingFieldsMessage();
    if (!message) {
      toast({ title: 'Tudo certo', description: 'Todos os campos obrigatórios já estão preenchidos.' });
      return;
    }
    if (!toWhatsAppNumber(form.telefone)) {
      toast({
        title: 'Sem telefone cadastrado',
        description: 'Preencha o telefone aqui para abrir a conversa direto com a pessoa.',
        variant: 'destructive',
      });
      return;
    }
    openWhatsApp(form.telefone, message);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Cabeçalho e rodapé fixos, corpo rolando no meio: com overflow-y-auto
          no dialog inteiro, a rolagem lateral aparecia junto e cortava os
          campos. `overflow-hidden` no container mata o eixo X de vez. */}
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <FileSignature className="h-5 w-5" />
            Gerar contrato
          </DialogTitle>
          <DialogDescription>
            {role === null
              ? 'Escolha o tipo de vaga para usar o modelo correspondente.'
              : 'Preencha os dados da contratada para gerar o PDF pronto para assinatura.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {role === null ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {roleOptions.map((opt) => (
              <Card
                key={opt.value}
                role="button"
                tabIndex={0}
                onClick={() => setRole(opt.value)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setRole(opt.value)}
                className="p-4 cursor-pointer hover:border-primary hover:bg-primary/5 transition-colors"
              >
                <opt.icon className="h-6 w-6 mb-2 text-primary" />
                <p className="font-medium">{opt.label}</p>
                <p className="text-xs text-muted-foreground mt-1">{opt.description}</p>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2">
              <span className="text-sm">
                Modelo: <span className="font-medium">{role === 'tech' ? 'Tech' : 'Comercial'}</span>
              </span>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => setRole(null)}>
                Trocar
              </Button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="contractType">Tipo de contrato</Label>
              <Select value={contractType} onValueChange={(value) => setContractType(value as ContractType)}>
                <SelectTrigger id="contractType">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pj">PJ (Pessoa Jurídica)</SelectItem>
                  <SelectItem value="estagio">Estágio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="contratadaNome">
                {isEstagio ? 'Nome do(a) estagiário(a)' : 'Nome / razão social da contratada'}
              </Label>
              <Input id="contratadaNome" value={form.contratadaNome} onChange={set('contratadaNome')} maxLength={200} />
              {errors.contratadaNome && <p className="text-xs text-destructive">{errors.contratadaNome}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="contratadaCnpj">{isEstagio ? 'CPF' : 'CNPJ'}</Label>
              <Input
                id="contratadaCnpj"
                value={form.contratadaCnpj}
                onChange={set('contratadaCnpj')}
                placeholder={isEstagio ? '000.000.000-00' : '00.000.000/0001-00'}
                maxLength={20}
              />
              {errors.contratadaCnpj && <p className="text-xs text-destructive">{errors.contratadaCnpj}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="contratadaEndereco">Endereço completo</Label>
              <Input
                id="contratadaEndereco"
                value={form.contratadaEndereco}
                onChange={set('contratadaEndereco')}
                placeholder="Rua, número, bairro, cidade/UF, CEP"
                maxLength={300}
              />
              {errors.contratadaEndereco && <p className="text-xs text-destructive">{errors.contratadaEndereco}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="telefone">Telefone (WhatsApp)</Label>
              <Input
                id="telefone"
                inputMode="tel"
                value={form.telefone}
                onChange={set('telefone')}
                placeholder="(31) 99999-9999"
                maxLength={25}
              />
              <p className="text-[11px] text-muted-foreground">
                Usado para abrir a conversa direto na cobrança de documentos e no pedido de dados.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
              <div className="space-y-2">
                <Label htmlFor="valorMensal">
                  {isEstagio ? 'Bolsa mensal (R$)' : 'Valor mensal (R$)'}
                </Label>
                <Input id="valorMensal" inputMode="decimal" value={form.valorMensal} onChange={set('valorMensal')} placeholder="3000" />
                {errors.valorMensal && <p className="text-xs text-destructive">{errors.valorMensal}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="dataInicio">
                  {isEstagio ? 'Início do estágio' : 'Início da prestação (opcional)'}
                </Label>
                <Input
                  id="dataInicio"
                  type="text"
                  inputMode="numeric"
                  placeholder="dd/mm/aaaa"
                  maxLength={10}
                  value={dataInicioDisplay}
                  onChange={handleDateChange('dataInicio', setDataInicioDisplay)}
                  onBlur={handleDateBlur('dataInicio', setDataInicioDisplay)}
                />
                <p className="text-[11px] text-muted-foreground">Se anterior à assinatura, inclui a cláusula de retroatividade.</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
              <div className="space-y-2">
                <Label htmlFor="cidadeAssinatura">Cidade da assinatura</Label>
                <Input id="cidadeAssinatura" value={form.cidadeAssinatura} onChange={set('cidadeAssinatura')} maxLength={100} />
                {errors.cidadeAssinatura && <p className="text-xs text-destructive">{errors.cidadeAssinatura}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="dataAssinatura">Data da assinatura</Label>
                <Input
                  id="dataAssinatura"
                  type="text"
                  inputMode="numeric"
                  placeholder="dd/mm/aaaa"
                  maxLength={10}
                  value={dataAssinaturaDisplay}
                  onChange={handleDateChange('dataAssinatura', setDataAssinaturaDisplay)}
                  onBlur={handleDateBlur('dataAssinatura', setDataAssinaturaDisplay)}
                />
                {errors.dataAssinatura && <p className="text-xs text-destructive">{errors.dataAssinatura}</p>}
              </div>
            </div>

            {/* Sem estes dados o termo não cumpre a Lei 11.788/2008, e o
                art. 3º, §2º converte o estágio em vínculo de emprego. */}
            {isEstagio && (
              <div className="space-y-4 rounded-lg border border-amber-500/30 bg-amber-500/[0.04] p-4">
                <div>
                  <p className="text-sm font-medium">Dados do estágio</p>
                  <p className="text-[11px] text-muted-foreground">
                    Exigidos pela Lei 11.788/2008. Em branco, viram linha para preencher à mão.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="modalidade">Modalidade</Label>
                  <Select
                    value={estagio.modalidade}
                    onValueChange={(v) => setEstagio((p) => ({ ...p, modalidade: v as EstagioModalidade }))}
                  >
                    <SelectTrigger id="modalidade">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nao_obrigatorio">Não obrigatório</SelectItem>
                      <SelectItem value="obrigatorio">Obrigatório</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {estagio.modalidade === 'obrigatorio'
                      ? 'Bolsa e auxílio-transporte são facultativos; o seguro pode ficar com a instituição.'
                      : 'Bolsa e auxílio-transporte são obrigatórios (art. 12); o seguro é da SalesOps.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="instituicaoNome">Instituição de ensino</Label>
                  <Input
                    id="instituicaoNome"
                    value={estagio.instituicaoNome}
                    onChange={(e) => setEstagio((p) => ({ ...p, instituicaoNome: e.target.value }))}
                    maxLength={200}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <Label htmlFor="instituicaoCnpj">CNPJ da instituição</Label>
                    <Input
                      id="instituicaoCnpj"
                      value={estagio.instituicaoCnpj}
                      onChange={(e) => setEstagio((p) => ({ ...p, instituicaoCnpj: e.target.value }))}
                      maxLength={20}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="instituicaoEndereco">Endereço da instituição</Label>
                    <Input
                      id="instituicaoEndereco"
                      value={estagio.instituicaoEndereco}
                      onChange={(e) => setEstagio((p) => ({ ...p, instituicaoEndereco: e.target.value }))}
                      maxLength={300}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <Label htmlFor="curso">Curso</Label>
                    <Input
                      id="curso"
                      value={estagio.curso}
                      onChange={(e) => setEstagio((p) => ({ ...p, curso: e.target.value }))}
                      maxLength={150}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="matricula">Matrícula</Label>
                    <Input
                      id="matricula"
                      value={estagio.matricula}
                      onChange={(e) => setEstagio((p) => ({ ...p, matricula: e.target.value }))}
                      maxLength={50}
                    />
                  </div>
                </div>

                {/* Supervisor(a) e orientador(a) entram nas DUAS modalidades:
                    o art. 9º, III e o art. 3º, §1º da Lei 11.788/2008 não
                    distinguem estágio obrigatório de não obrigatório. */}
                <>
                    <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                      <div className="space-y-2">
                        <Label htmlFor="supervisorNome">Supervisor(a) na SalesOps</Label>
                        <Input
                          id="supervisorNome"
                          value={estagio.supervisorNome}
                          onChange={(e) => setEstagio((p) => ({ ...p, supervisorNome: e.target.value }))}
                          maxLength={150}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="supervisorCargo">Cargo do(a) supervisor(a)</Label>
                        <Input
                          id="supervisorCargo"
                          value={estagio.supervisorCargo}
                          onChange={(e) => setEstagio((p) => ({ ...p, supervisorCargo: e.target.value }))}
                          maxLength={100}
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                      <div className="space-y-2">
                        <Label htmlFor="professorOrientador">Professor(a) orientador(a)</Label>
                        <Input
                          id="professorOrientador"
                          value={estagio.professorOrientador}
                          onChange={(e) => setEstagio((p) => ({ ...p, professorOrientador: e.target.value }))}
                          maxLength={150}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="supervisorExperiencia">Formação/experiência do(a) supervisor(a)</Label>
                        <Input
                          id="supervisorExperiencia"
                          value={estagio.supervisorExperiencia}
                          onChange={(e) => setEstagio((p) => ({ ...p, supervisorExperiencia: e.target.value }))}
                          maxLength={200}
                          placeholder="Ex.: formação em Administração"
                        />
                      </div>
                    </div>
                  </>

                {/* Sem campo de término: o estágio dura 1 ano a partir do
                    início, e o PDF calcula a data (ver estagioDataTermino). */}
                <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <Label htmlFor="jornadaDiaria">Horas por dia</Label>
                    <Input
                      id="jornadaDiaria"
                      inputMode="numeric"
                      value={estagio.jornadaDiaria}
                      onChange={(e) => setEstagio((p) => ({ ...p, jornadaDiaria: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="jornadaSemanal">Horas por semana</Label>
                    <Input
                      id="jornadaSemanal"
                      inputMode="numeric"
                      value={estagio.jornadaSemanal}
                      onChange={(e) => setEstagio((p) => ({ ...p, jornadaSemanal: e.target.value }))}
                    />
                  </div>
                </div>
                {Number(estagio.jornadaDiaria) > 6 || Number(estagio.jornadaSemanal) > 30 ? (
                  <p className="text-[11px] text-destructive">
                    O art. 10 da Lei 11.788/2008 limita a 6h por dia e 30h por semana no ensino
                    superior. Acima disso, o estágio vira vínculo de emprego.
                  </p>
                ) : null}

                {/* Rubrica separada da bolsa: o art. 12 da Lei 11.788/2008
                    trata o auxílio-transporte como obrigação própria, e
                    embutido na bolsa ele deixa de existir. */}
                <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <Label htmlFor="auxilioTransporte">Auxílio-transporte por dia presencial (R$)</Label>
                    <Input
                      id="auxilioTransporte"
                      inputMode="decimal"
                      value={estagio.auxilioTransporte}
                      onChange={(e) => setEstagio((p) => ({ ...p, auxilioTransporte: e.target.value }))}
                      placeholder="0,00"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Em branco, o termo prevê reembolso do custo efetivo mediante comprovação.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="periodicidadeBolsa">Apuração da bolsa complementar</Label>
                    <Select
                      value={estagio.periodicidadeBolsa}
                      onValueChange={(v) =>
                        setEstagio((p) => ({ ...p, periodicidadeBolsa: v as 'mensal' | 'trimestral' }))
                      }
                    >
                      <SelectTrigger id="periodicidadeBolsa">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mensal">Mensal</SelectItem>
                        <SelectItem value="trimestral">Trimestral</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <Label htmlFor="seguradora">Seguradora</Label>
                    <Input
                      id="seguradora"
                      value={estagio.seguradora}
                      onChange={(e) => setEstagio((p) => ({ ...p, seguradora: e.target.value }))}
                      maxLength={150}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="apolice">Apólice n°</Label>
                    <Input
                      id="apolice"
                      value={estagio.apolice}
                      onChange={(e) => setEstagio((p) => ({ ...p, apolice: e.target.value }))}
                      maxLength={60}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        </div>

        {/* As três ações auxiliares viram só ícone (com tooltip e aria-label)
            para o rodapé caber numa linha só: com os rótulos completos ele
            transbordava a caixa e levava junto a barra de rolagem lateral.
            space-x-0 anula o espaçamento da base, que somaria ao gap. */}
        <DialogFooter className="flex-row items-center gap-2 border-t px-6 py-4 sm:gap-2 sm:space-x-0">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="mr-auto">
            Cancelar
          </Button>
          {role !== null && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => saveDraft()}
                  disabled={isSaving || isLoading}
                  aria-label="Salvar dados"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Salvar dados</TooltipContent>
            </Tooltip>
          )}
          {role !== null && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handleCopyMissingFields}
                  aria-label="Copiar mensagem"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Copiar mensagem</TooltipContent>
            </Tooltip>
          )}
          {role !== null && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handleAskMissingFieldsOnWhatsApp}
                  aria-label="Pedir no WhatsApp"
                >
                  <MessageCircle className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Pedir no WhatsApp</TooltipContent>
            </Tooltip>
          )}
          <Button onClick={handleGenerate} disabled={role === null}>
            <Download className="h-4 w-4 mr-1" />
            Gerar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}