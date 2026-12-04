// Modelos de contrato da SalesOps.
//
// Quatro documentos saem daqui, pela combinação de vínculo e área:
//   PJ + comercial      -> Contrato de Prestação de Serviços de Consultoria Comercial
//   PJ + tech           -> Contrato de Prestação de Serviços de Consultoria e Desenvolvimento
//   estágio + comercial -> Termo de Compromisso de Estágio (plano de atividades comercial)
//   estágio + tech      -> Termo de Compromisso de Estágio (plano de atividades técnico)
//
// O texto segue a revisão contratual de agosto/2026, que teve dois objetivos:
// eliminar cláusulas que criavam risco de reconhecimento de vínculo empregatício
// e corrigir desequilíbrios entre as partes. Onde uma cláusula existe para
// afastar vínculo, o comentário diz isso — são as que não podem ser "melhoradas"
// sem quebrar a razão de existirem.

export type ContractRole = 'comercial' | 'tech';
export type ContractType = 'pj' | 'estagio';

export type ContractBlock =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'item'; text: string }
  | { kind: 'pagebreak' };

/** Art. 2º da Lei 11.788/2008: muda quem paga o seguro e se a bolsa é devida. */
export type EstagioModalidade = 'obrigatorio' | 'nao_obrigatorio';

/**
 * Dados que só o estágio exige. Estágio não é prestação de serviços: é ato
 * educativo escolar supervisionado, firmado entre TRÊS partes. Sem estes dados
 * o termo não cumpre a Lei 11.788/2008, e o art. 3º, §2º converte o estágio em
 * vínculo de emprego.
 */
export interface EstagioFields {
  modalidade: EstagioModalidade;
  instituicaoNome: string;
  instituicaoCnpj: string;
  instituicaoEndereco: string;
  curso: string;
  matricula: string;
  /** Art. 9º, III: funcionário do quadro, com formação na área do curso. */
  supervisorNome: string;
  supervisorCargo: string;
  /** A lei exige formação OU experiência na área; é o que sustenta a indicação. */
  supervisorExperiencia?: string;
  /** Art. 3º, §1º: acompanhamento pela instituição. */
  professorOrientador: string;
  /** Art. 10: teto de 6h/30h no ensino superior. */
  jornadaDiaria: number;
  jornadaSemanal: number;
  /** Art. 11: no máximo 2 anos na mesma concedente. */
  dataTermino: string; // ISO yyyy-mm-dd
  /** Art. 12: em rubrica própria, por dia de comparecimento presencial. */
  auxilioTransporte: number;
  /** Apuração da bolsa complementar de desempenho. */
  periodicidadeBolsa?: 'mensal' | 'trimestral';
  /** Art. 9º, IV: seguro contra acidentes pessoais em favor do estagiário. */
  seguradora: string;
  apolice: string;
}

/**
 * Duração padrão do estágio na SalesOps: 1 ano a partir do início.
 *
 * Usada quando não há data de término informada. O art. 11 da Lei 11.788/2008
 * limita a 2 anos na mesma concedente, então um ano cabe com folga e ainda
 * permite uma prorrogação por aditivo.
 */
export function estagioDataTermino(inicioIso: string): string {
  const [y, m, d] = inicioIso.split('-').map(Number);
  if (!y || !m || !d) return '';
  // Um dia antes de completar o aniversário: 10/03/2026 → 09/03/2027.
  const fim = new Date(y + 1, m - 1, d, 12);
  fim.setDate(fim.getDate() - 1);
  return `${fim.getFullYear()}-${String(fim.getMonth() + 1).padStart(2, '0')}-${String(fim.getDate()).padStart(2, '0')}`;
}

export interface ContractFields {
  role: ContractRole;
  contractType: ContractType;
  /** No estágio, é o nome do estagiário. */
  contratadaNome: string;
  /** No estágio, é o CPF do estagiário. */
  contratadaCnpj: string;
  contratadaEndereco: string;
  /** No estágio, é o valor da bolsa. */
  valorMensal: number;
  dataInicio?: string; // ISO yyyy-mm-dd (opcional)
  cidadeAssinatura: string;
  dataAssinatura: string; // ISO yyyy-mm-dd
  estagio?: EstagioFields;
}

const CONTRATANTE =
  '[RAZÃO SOCIAL], inscrita no CNPJ sob o nº [CNPJ], com sede em [ENDEREÇO], neste ato representada na forma de seus atos constitutivos';

/** Marca de campo a preencher, igual à usada nos contratos revisados. */
const PENDENTE = '[•]';
const ou = (v: string | number | undefined | null): string => {
  const s = v == null ? '' : String(v).trim();
  return s ? s : PENDENTE;
};

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
const DEZ_A_DEZENOVE = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function abaixoDeMil(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const partes: string[] = [];
  if (c > 0) partes.push(CENTENAS[c]);
  if (resto > 0) {
    if (resto < 10) partes.push(UNIDADES[resto]);
    else if (resto < 20) partes.push(DEZ_A_DEZENOVE[resto - 10]);
    else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(u > 0 ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
    }
  }
  return partes.join(' e ');
}

/** Converte um valor em reais para extenso (pt-BR). Suporta até milhões. */
export function valorPorExtenso(valor: number): string {
  const inteiro = Math.floor(Math.abs(valor));
  const centavos = Math.round((Math.abs(valor) - inteiro) * 100);

  const partes: string[] = [];
  const milhoes = Math.floor(inteiro / 1_000_000);
  const milhares = Math.floor((inteiro % 1_000_000) / 1000);
  const resto = inteiro % 1000;

  if (milhoes > 0) partes.push(`${abaixoDeMil(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`);
  if (milhares > 0) partes.push(milhares === 1 ? 'mil' : `${abaixoDeMil(milhares)} mil`);
  if (resto > 0) partes.push(abaixoDeMil(resto));

  let texto = partes.join(' e ');
  if (!texto) texto = 'zero';
  // "doze milhões DE reais", mas "doze mil reais": a preposição só entra quando
  // o número termina em milhão/milhões, sem nada depois.
  const terminaEmMilhoes = milhoes > 0 && milhares === 0 && resto === 0;
  texto = `${texto} ${terminaEmMilhoes ? 'de ' : ''}${inteiro === 1 ? 'real' : 'reais'}`;

  if (centavos > 0) {
    texto += ` e ${abaixoDeMil(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`;
  }
  return texto;
}

/** Inteiro por extenso, sem moeda — usado para as horas da jornada de estágio. */
function inteiroPorExtenso(n: number): string {
  const inteiro = Math.floor(Math.abs(n));
  if (inteiro === 0) return 'zero';
  const milhares = Math.floor(inteiro / 1000);
  const resto = inteiro % 1000;
  const partes: string[] = [];
  if (milhares > 0) partes.push(milhares === 1 ? 'mil' : `${abaixoDeMil(milhares)} mil`);
  if (resto > 0) partes.push(abaixoDeMil(resto));
  return partes.join(' e ');
}

export function formatBRL(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Valor em reais com o extenso entre parênteses, ou [•] quando não informado. */
const dinheiro = (v?: number | null): string =>
  v && v > 0 ? `R$ ${formatBRL(v)} (${valorPorExtenso(v)})` : `R$ ${PENDENTE}`;

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function dataPorExtenso(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')} de ${MESES[m - 1]} de ${y}`;
}

function dataCurta(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export const ROLE_LABELS: Record<ContractRole, string> = {
  comercial: 'Comercial',
  tech: 'Tech',
};

export const TYPE_LABELS: Record<ContractType, string> = {
  pj: 'PJ',
  estagio: 'Estágio',
};

// ---------------------------------------------------------------------------
// PJ
// ---------------------------------------------------------------------------

/** Frentes de atuação do objeto, por área. */
const FRENTES_COMERCIAL = [
  '1.1.1. Prospecção de clientes e parceiros;',
  '1.1.2. Acompanhamento e gerenciamento da relação com clientes e parceiros;',
  '1.1.3. Condução e acompanhamento de processos de venda até o fechamento;',
  '1.1.4. Consultoria comercial e desenho de abordagens, cadências e materiais de venda;',
  '1.1.5. Suporte administrativo diretamente vinculado ao fechamento de vendas, tais como emissão de invoice e tratativas correlatas;',
  '1.1.6. Participação presencial em eventos, desde que previamente acordada entre as partes;',
  '1.1.7. Organização e planejamento orçamentário da área comercial, fornecendo as premissas necessárias à elaboração do orçamento pelo departamento administrativo financeiro da CONTRATANTE;',
  '1.1.8. Participação em reuniões relacionadas ao escopo comercial;',
  '1.1.9. Consultoria comercial e gestão de projetos previamente acordados entre as partes.',
];

// Escopo fechado de propósito: objeto ilimitado é descrição de cargo, não de
// serviço, e escopo aberto é um dos indicadores mais fortes de vínculo. Por isso
// saíram "apoio administrativo de caráter geral", "business development" e o
// item guarda-chuva de "demais atividades correlatas".
const FRENTES_TECH = [
  '1.1.1. Desenvolvimento, implementação e manutenção de ferramentas e sistemas internos da CONTRATANTE;',
  '1.1.2. Desenvolvimento, implementação e manutenção de soluções e entregas técnicas destinadas a clientes da CONTRATANTE;',
  '1.1.3. Integração de sistemas, automações e rotinas de dados relacionadas às soluções desenvolvidas;',
  '1.1.4. Elaboração de documentação técnica e de processos relativos às ferramentas e soluções desenvolvidas;',
  '1.1.5. Participação em reuniões técnicas de alinhamento e de especificação de entregas;',
  '1.1.6. Atividades técnicas correlatas às anteriores, desde que especificadas em Ordem de Serviço própria, na forma da Cláusula 1.2.',
];

function buildPj(fields: ContractFields): ContractBlock[] {
  const isTech = fields.role === 'tech';
  const b: ContractBlock[] = [];
  const multa = `3 (três) vezes a remuneração mensal prevista na Cláusula 3`;

  b.push({
    kind: 'title',
    text: isTech
      ? 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE CONSULTORIA E DESENVOLVIMENTO'
      : 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE CONSULTORIA COMERCIAL',
  });

  b.push({ kind: 'paragraph', text: 'Pelo presente Contrato de Prestação de Serviços, que entre si celebram:' });
  b.push({ kind: 'paragraph', text: `CONTRATANTE: ${CONTRATANTE};` });
  b.push({
    kind: 'paragraph',
    text: `CONTRATADA: ${ou(fields.contratadaNome)}, pessoa jurídica de direito privado, inscrita no CNPJ sob o n° ${ou(fields.contratadaCnpj)}, com sede em ${ou(fields.contratadaEndereco)}, neste ato representada na forma de seus atos constitutivos;`,
  });
  b.push({ kind: 'paragraph', text: 'Resolvem as Partes firmar o presente Contrato, que se regerá pelos termos e condições a seguir.' });

  b.push({ kind: 'heading', text: '1. OBJETO E AUTONOMIA DA CONTRATADA' });
  b.push({
    kind: 'paragraph',
    text: isTech
      ? '1.1. A CONTRATANTE, sem vínculo empregatício de qualquer natureza, contrata os serviços profissionais da CONTRATADA para a prestação de serviços técnicos de desenvolvimento e consultoria em tecnologia, compreendendo as seguintes frentes de atuação:'
      : '1.1. A CONTRATANTE, sem vínculo empregatício de qualquer natureza, contrata os serviços profissionais da CONTRATADA para a prestação de serviços de consultoria comercial e de suporte a clientes, compreendendo as seguintes frentes de atuação:',
  });
  (isTech ? FRENTES_TECH : FRENTES_COMERCIAL).forEach((text) => b.push({ kind: 'item', text }));

  // Contrato de prestação de serviços se prova por ENTREGA. Sem entregável
  // definido, o que sobra é disponibilidade de tempo — que é a marca do
  // contrato de trabalho.
  b.push({
    kind: 'paragraph',
    text: '1.2. Os serviços serão contratados e especificados por meio de Ordens de Serviço, formalizadas por e-mail ou por ferramenta de gestão adotada pelas partes, das quais constarão o escopo, os entregáveis, os critérios de aceite e o prazo. As Ordens de Serviço integram este Contrato para todos os fins e constituem o parâmetro objetivo de aferição do cumprimento das obrigações da CONTRATADA. O modelo de Ordem de Serviço consta do Anexo I.',
  });

  // Coração da defesa contra pejotização.
  b.push({
    kind: 'paragraph',
    text: '1.3. Da autonomia. A CONTRATADA prestará os serviços com plena autonomia técnica, organizacional e de execução, sem subordinação jurídica, pessoalidade ou habitualidade próprias do vínculo de emprego, sendo-lhe assegurado, em especial:',
  });
  [
    '(i) definir livremente seus horários, sua carga de trabalho, seus métodos e o local de execução dos serviços, respeitados apenas os prazos e as entregas acordados nas Ordens de Serviço;',
    '(ii) prestar serviços a terceiros, inclusive de forma concomitante e sem necessidade de autorização, comunicação ou anuência da CONTRATANTE, observadas exclusivamente as vedações da Cláusula 8;',
    '(iii) executar os serviços por meio de seus sócios, empregados ou subcontratados, mediante prévia comunicação à CONTRATANTE, permanecendo integralmente responsável pela qualidade e pela confidencialidade das entregas;',
    '(iv) utilizar meios, equipamentos e infraestrutura próprios, assumindo os riscos econômicos de sua atividade.',
  ].forEach((text) => b.push({ kind: 'item', text }));
  [
    '1.3.1. A CONTRATADA não se submete a controle de jornada, registro de ponto, escala, poder disciplinar, advertência, suspensão ou qualquer sanção de natureza trabalhista, e não integra o quadro funcional, o organograma ou a estrutura hierárquica da CONTRATANTE.',
    '1.3.2. A participação da CONTRATADA em reuniões de alinhamento tem por finalidade exclusiva a coordenação das entregas e o intercâmbio de informações necessárias à execução dos serviços, não caracterizando subordinação jurídica.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '2. OBRIGAÇÕES ASSUMIDAS' });
  b.push({ kind: 'paragraph', text: '2.1. São obrigações da CONTRATADA, sem prejuízo das demais previstas neste Contrato e na legislação pertinente:' });
  [
    '2.1.1. Executar as entregas acordadas nas Ordens de Serviço, observando o escopo, os critérios de aceite e os prazos nelas definidos.',
    // "Cultura" e "normas de controle" são vocabulário de poder diretivo e eram
    // lidos como subordinação. Foram trocados por compliance e padrão técnico.
    '2.1.2. Observar as políticas de compliance, de segurança da informação e de proteção de dados da CONTRATANTE, bem como os padrões técnicos e de qualidade previamente acordados para as entregas, preservada integralmente a autonomia da CONTRATADA quanto à forma, ao método, ao horário e ao local de execução dos serviços.',
    '2.1.2.1. As diretrizes emitidas pela CONTRATANTE limitam-se à definição do resultado esperado e dos padrões de entrega, não constituindo ordem de serviço de natureza hierárquica, controle de jornada ou exercício de poder diretivo ou disciplinar sobre a CONTRATADA ou sobre seus sócios, empregados e prepostos.',
    '2.1.3. Comunicar à CONTRATANTE, com antecedência razoável, riscos, impedimentos ou desvios de prazo identificados na execução dos serviços, propondo alternativas.',
    isTech
      ? '2.1.4. Documentar as soluções desenvolvidas e transferir à CONTRATANTE o conhecimento técnico necessário à sua operação e manutenção, no âmbito das Ordens de Serviço vigentes.'
      : '2.1.4. Assessorar a CONTRATANTE no desenvolvimento comercial e na gestão da relação com sua carteira de clientes, no âmbito das Ordens de Serviço vigentes.',
    '2.1.5. Desempenhar os serviços com responsabilidade e ética profissional, mantendo, durante toda a vigência do Contrato, as condições de habilitação, regularidade fiscal e qualificação técnica que fundamentaram sua contratação.',
    '2.1.6. Disponibilizar-se para atividades presenciais quando previamente acordadas entre as partes, correndo por conta da CONTRATANTE os custos de deslocamento e estadia.',
  ].forEach((text) => b.push({ kind: 'item', text }));
  b.push({ kind: 'paragraph', text: '2.2. São obrigações da CONTRATANTE, sem prejuízo das demais previstas neste Contrato e na legislação pertinente:' });
  [
    '2.2.1. Fornecer todas as informações necessárias a dirimir dúvidas e a orientar a CONTRATADA naquilo que for necessário ao perfeito cumprimento deste Contrato.',
    '2.2.2. Fornecer à CONTRATADA os materiais e acessos necessários ao bom e fiel cumprimento do presente Contrato, quando solicitados previamente e justificados.',
    '2.2.3. Efetuar os pagamentos nas condições e nos prazos previstos na Cláusula 3.',
    '2.2.4. Abster-se de exercer sobre a CONTRATADA, seus sócios, empregados e prepostos qualquer forma de poder diretivo, disciplinar ou de controle de jornada, respeitando a autonomia prevista na Cláusula 1.3.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '3. FORMA DE PAGAMENTO' });
  [
    // "Remuneração mensal", e não "valor do presente Contrato": o texto antigo
    // era ambíguo e podia ser lido como valor total de contrato por prazo
    // indeterminado.
    `3.1. Pelos serviços objeto deste Contrato, a CONTRATANTE pagará à CONTRATADA a remuneração mensal de ${dinheiro(fields.valorMensal)}, correspondente ao conjunto de entregas do respectivo período de apuração.`,
    // Prazo contado do recebimento da nota, e não "até o quinto dia útil do
    // mês", que é literalmente a regra de pagamento de salário do art. 459 da CLT.
    '3.1.1. Concluído cada período de apuração, a CONTRATADA emitirá a nota fiscal de prestação de serviços, e a CONTRATANTE efetuará o pagamento em até 5 (cinco) dias úteis contados do seu recebimento, mediante depósito em conta bancária de titularidade da CONTRATADA.',
    '3.1.2. Os pagamentos serão realizados exclusivamente mediante nota fiscal de prestação de serviços emitida pela CONTRATADA e em conta bancária de sua titularidade, não se admitindo pagamento a pessoa física ou a terceiros, tampouco a emissão de Recibo de Pagamento a Autônomo (RPA) ou de documento equivalente.',
    '3.1.3. Em caso de inadimplência ou atraso no pagamento, incidirá multa contratual de 2% (dois por cento) e juros de mora de 1% (um por cento) ao mês, pro rata die, sobre o valor devido.',
    // Revisão negociada, não indexação automática. A redação anterior obrigava
    // a conceder IPCA todo ano: virava crédito do prestador mesmo quando a
    // SalesOps já tinha aumentado o valor por outro motivo. Aqui a obrigação é de
    // negociar, e só quando alguém pede — o silêncio não gera direito nenhum.
    '3.1.4. A remuneração prevista nesta Cláusula poderá ser revista a cada 12 (doze) meses, contados do início da vigência ou da última revisão, mediante solicitação de qualquer das partes, tendo como referência a variação acumulada do IPCA/IBGE no período, ou outro índice que venha a substituí-lo na hipótese de sua extinção. O resultado da revisão será formalizado por escrito entre as partes.',
    '3.1.5. Não havendo solicitação de revisão na forma da Cláusula 3.1.4, a remuneração permanece inalterada, não se aplicando reajuste automático por índice de preços.',
    // Sem isso, aumento concedido em janeiro e revisão pedida em agosto se
    // somam: paga-se duas vezes pelo mesmo período. A ressalva do escopo evita
    // o inverso — descontar da inflação um valor que remunera entrega a mais.
    '3.1.6. Para fins da revisão prevista na Cláusula 3.1.4 serão considerados os aumentos de remuneração concedidos e os valores variáveis pagos à CONTRATADA no período, a qualquer título, incluindo bonificações, comissões e prêmios, os quais compensam, até o seu montante, eventual recomposição pretendida. Não se compensam os aumentos decorrentes de ampliação do escopo dos serviços formalizada em Ordem de Serviço, que remuneram entregas adicionais.',
    '3.2. A CONTRATADA obriga-se a recolher diretamente os tributos e encargos sob sua responsabilidade, incluindo ISS, INSS, taxas de fiscalização dos órgãos competentes e demais exigidos pela legislação, obrigando-se a apresentar à CONTRATANTE os respectivos comprovantes sempre que solicitado.',
    '3.3. A CONTRATANTE se obriga a fornecer passagem, hospedagem, translado e alimentação ao representante da CONTRATADA sempre que necessário ao fiel cumprimento do objeto deste Contrato.',
    '3.4. Havendo despesas extraordinárias relativas ao fiel cumprimento deste Contrato, desde que previamente apresentadas e aprovadas pela CONTRATANTE, esta se obriga a ressarcir a CONTRATADA mediante apresentação das notas fiscais e dos comprovantes de pagamento, enviados por e-mail logo que possível.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  let n = 4;
  if (fields.dataInicio) {
    const inicio = dataCurta(fields.dataInicio);
    b.push({ kind: 'heading', text: `${n}. RETROATIVIDADE DOS EFEITOS` });
    [
      `${n}.1. As partes declaram, de comum acordo e de boa-fé, que os serviços objeto do presente Contrato tiveram início em ${inicio}, data anterior à assinatura deste instrumento. Em razão disso, ajustam que todos os direitos, obrigações, prazos, condições de pagamento e demais disposições aqui pactuadas produzirão efeitos retroativos a partir da referida data, ratificando-se expressamente todos os atos, serviços prestados e valores devidos no período compreendido entre ${inicio} e a data de assinatura deste Contrato, como se desde então estivesse formalmente celebrado.`,
      // Sem esta declaração, a retroatividade documentava um período SEM
      // contrato — o que trabalhava contra a empresa em vez de a favor.
      `${n}.2. As partes declaram que, no período retroativo referido na Cláusula ${n}.1, os serviços foram prestados nas mesmas condições de autonomia previstas na Cláusula 1.3 e que os pagamentos correspondentes foram integralmente realizados mediante emissão de nota fiscal de prestação de serviços pela CONTRATADA, nada mais havendo a reclamar a esse título.`,
      'Parágrafo único. As partes reconhecem que a presente cláusula de retroatividade reflete fielmente a realidade da relação contratual estabelecida, não havendo entre si qualquer pendência, divergência ou ressalva quanto aos serviços prestados e às condições aplicáveis ao período retroativo.',
    ].forEach((text) => b.push({ kind: 'paragraph', text }));
    n += 1;
  }

  b.push({ kind: 'heading', text: `${n}. PRAZO` });
  b.push({
    kind: 'paragraph',
    text: `${n}.1. O prazo de duração deste Contrato é indeterminado, iniciando-se em ${dataPorExtenso(fields.dataInicio || fields.dataAssinatura)}.`,
  });
  n += 1;

  const nSig = n;
  b.push({ kind: 'heading', text: `${nSig}. RESPONSABILIDADE E SIGILO DA INFORMAÇÃO` });
  b.push({
    kind: 'paragraph',
    text: `${nSig}.1. A CONTRATADA reconhece que, no exercício de suas atribuições, poderá ter acesso, voluntária ou involuntariamente, a informações exclusivas e confidenciais da CONTRATANTE, de seus clientes ou de terceiros. Por esta razão, a CONTRATADA assume, por si, por seus sucessores, por seus sócios, empregados e por terceiros que venha a utilizar na execução do Contrato, salvo em razão de ordem judicial ou do exercício do poder de polícia pelos órgãos da Administração Pública, o compromisso de manter absoluta confidencialidade e sigilo sobre todas as informações a que tiver acesso durante a execução dos serviços, comprometendo-se a:`,
  });
  [
    `${nSig}.1.1. Não utilizar as informações confidenciais a que tiver acesso para gerar benefício próprio exclusivo ou unilateral, presente ou futuro, ou para uso de terceiros.`,
    `${nSig}.1.2. Não efetuar gravação, fotografia ou cópia, por qualquer meio, de documentação, base de dados, sistemas computacionais, informações, técnicas operacionais ou outras tecnologias a que tiver acesso, salvo mediante autorização expressa da CONTRATANTE.`,
    `${nSig}.1.3. Não se apropriar de material confidencial ou sigiloso, de informações e de documentos que venham a ser disponibilizados.`,
    `${nSig}.1.4. Não repassar o conhecimento das informações a que tiver acesso, responsabilizando-se por todas as pessoas que vierem a ter acesso às informações por seu intermédio.`,
  ].forEach((text) => b.push({ kind: 'item', text }));
  [
    `${nSig}.2. Para os fins desta Cláusula, consideram-se informações confidenciais e sigilosas, sem limitação, quaisquer técnicas, know-how, design, especificações, correspondência, desenhos, tabelas, dados, processos, fórmulas, códigos, cadastros, fluxogramas, croquis, fotografias, áudios, vídeos, softwares, contratos, planos de negócio, propostas comerciais, projetos, diagramas lógicos, modelos, resultados de pesquisas financeiras e comerciais, e nomes de clientes, revendedores, distribuidores e fornecedores.`,
    `${nSig}.2.1. Serão ainda consideradas confidenciais todas as informações assim identificadas pela CONTRATANTE, por meio de legenda ou de outras marcações, ou que, devido às circunstâncias da revelação ou à própria natureza da informação, devam ser consideradas confidenciais.`,
    `${nSig}.3. As obrigações e restrições de confidencialidade e sigilo terão eficácia durante a vigência do Contrato, incluindo qualquer prorrogação, permanecendo em vigor após o seu término pelo prazo de 5 (cinco) anos.`,
    // Multa proporcional: o art. 413 do Código Civil manda o juiz reduzir a
    // penalidade manifestamente excessiva, e multa desproporcional acaba virando
    // prova de desequilíbrio contra quem a redigiu.
    `${nSig}.4. A violação comprovada dos compromissos de confidencialidade e sigilo assumidos neste Contrato sujeita a parte infratora a multa não compensatória de ${multa}, sem prejuízo da indenização por perdas e danos efetivamente comprovados e da rescisão imediata do Contrato.`,
    `${nSig}.5. As obrigações de confidencialidade previstas nesta Cláusula são recíprocas, aplicando-se igualmente à CONTRATANTE quanto às informações técnicas, metodologias, propostas e dados de titularidade da CONTRATADA a que venha a ter acesso.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));
  n += 1;

  const nPi = n;
  b.push({ kind: 'heading', text: `${nPi}. PROPRIEDADE INTELECTUAL E TITULARIDADE DOS DADOS` });
  [
    `${nPi}.1. Todos os resultados, entregas, obras, criações, desenvolvimentos, materiais, documentos, metodologias, relatórios e demais produtos elaborados pela CONTRATADA em razão deste Contrato, isolada ou conjuntamente com a CONTRATANTE ou com terceiros, pertencem exclusivamente à CONTRATANTE.`,
    `${nPi}.1.1. A CONTRATADA cede e transfere à CONTRATANTE, de forma total, definitiva, irrevogável e irretratável, sem limitação de tempo, território ou modalidade de utilização, a totalidade dos direitos patrimoniais de autor e demais direitos de propriedade intelectual incidentes sobre os produtos referidos no item anterior, considerando-se tal cessão integralmente remunerada pelo valor previsto na Cláusula 3.`,
    `${nPi}.1.2. A cessão prevista nesta Cláusula independe de qualquer formalidade adicional e produz efeitos desde a criação de cada produto, obrigando-se a CONTRATADA a firmar os documentos complementares necessários ao seu registro ou à sua comprovação perante terceiros.`,
    `${nPi}.2. A carteira de clientes, os cadastros, os contatos, os leads, as propostas, os históricos de negociação, os registros de atendimento e quaisquer dados inseridos, produzidos ou coletados em sistemas, plataformas ou ferramentas da CONTRATANTE são de titularidade exclusiva desta, ainda que prospectados, captados, desenvolvidos ou alimentados pela CONTRATADA.`,
    `${nPi}.2.1. A CONTRATADA não poderá utilizar, copiar, exportar, reproduzir, comercializar ou transferir a terceiros, no todo ou em parte, os dados e as informações referidos nesta Cláusula para finalidade diversa da execução deste Contrato.`,
    `${nPi}.3. Os dados pessoais eventualmente tratados pela CONTRATADA em razão deste Contrato serão tratados exclusivamente em nome e conforme as instruções da CONTRATANTE, na qualidade de controladora, nos termos da Lei n° 13.709/2018, obrigando-se a CONTRATADA a adotar as medidas de segurança adequadas, a não utilizá-los para finalidades próprias e a comunicar à CONTRATANTE, em até 48 (quarenta e oito) horas, qualquer incidente de segurança de que tenha conhecimento.`,
    `${nPi}.4. A marca, o nome empresarial, os sinais distintivos, os softwares, as bases de dados, os materiais e as metodologias da CONTRATANTE são de sua propriedade exclusiva, e a sua utilização pela CONTRATADA fica restrita ao estrito cumprimento deste Contrato, cessando automaticamente com o seu término.`,
    `${nPi}.5. Permanecem de titularidade da CONTRATADA os direitos de propriedade intelectual por ela desenvolvidos anteriormente e de forma independente a este Contrato, ficando a CONTRATANTE, contudo, titular de licença de uso gratuita, perpétua e irrevogável sobre tais elementos na medida em que estejam incorporados aos produtos entregues.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));
  if (isTech) {
    b.push({
      kind: 'paragraph',
      text: `${nPi}.5.1. A CONTRATADA obriga-se a identificar, em cada entrega, os componentes preexistentes de sua titularidade e os componentes de terceiros nela incorporados, com a indicação das respectivas licenças de uso, de modo a permitir à CONTRATANTE a plena avaliação dos direitos aplicáveis.`,
    });
  }
  b.push({
    kind: 'paragraph',
    text: `${nPi}.6. Extinto este Contrato, por qualquer motivo, a CONTRATADA obriga-se a, no prazo de 10 (dez) dias, devolver ou eliminar definitivamente todos os dados, arquivos, materiais e informações da CONTRATANTE que estejam em seu poder, bem como a restituir os acessos, as credenciais, os equipamentos e os demais recursos que lhe tenham sido disponibilizados, não podendo reter cópias de qualquer natureza.`,
  });
  n += 1;

  const nNc = n;
  b.push({ kind: 'heading', text: `${nNc}. NÃO CONCORRÊNCIA, NÃO ALICIAMENTO E VEDAÇÃO DE ATENDIMENTO A CLIENTES` });
  [
    // Protege o ativo que de fato importa — a carteira — e remove a aparência
    // de exclusividade, que era o maior risco do texto antigo. Restrição
    // objetiva e proporcional é restrição que o Judiciário executa.
    `${nNc}.1. Durante toda a vigência deste Contrato, a CONTRATADA, por si, por seus sócios, empregados, prepostos e subcontratados, obriga-se a não prestar serviços, de forma direta ou indireta, a título oneroso ou gratuito, como autônoma, empregada, sócia, associada, consultora ou por meio de sociedade própria ou de terceiros, a clientes, ex-clientes e prospects ativos da CONTRATANTE, tampouco a intermediar, indicar ou viabilizar que terceiros o façam.`,
    `${nNc}.1.1. Para os fins deste Contrato, entende-se por "clientes da CONTRATANTE" as pessoas físicas ou jurídicas que (i) tenham contratado serviços da CONTRATANTE nos 24 (vinte e quatro) meses anteriores, (ii) constem como oportunidades em negociação nos sistemas, CRM ou bases da CONTRATANTE, ou (iii) tenham sido apresentados, prospectados ou atendidos pela CONTRATADA em razão deste Contrato.`,
    `${nNc}.1.2. A CONTRATANTE manterá, e disponibilizará à CONTRATADA sempre que solicitado, relação atualizada dos clientes abrangidos por esta Cláusula, de modo a assegurar a delimitação objetiva da vedação.`,
    `${nNc}.2. Pelo prazo de 24 (vinte e quatro) meses contados do término deste Contrato, por qualquer motivo, a CONTRATADA obriga-se a não prestar serviços, direta ou indiretamente, aos clientes definidos na Cláusula ${nNc}.1.1 com os quais tenha mantido contato, acesso a informações ou atuação nos 12 (doze) meses anteriores ao término, nem a solicitá-los, abordá-los ou aliciá-los para deixar de contratar com a CONTRATANTE ou para reduzir o volume de negócios com ela.`,
    isTech
      ? `${nNc}.3. Durante a vigência deste Contrato, a CONTRATADA obriga-se a não exercer, direta ou indiretamente, atividade que configure conflito de interesses com a CONTRATANTE, assim entendida a prestação de serviços de tecnologia a empresas concorrentes diretas da CONTRATANTE no segmento de consultoria comercial terceirizada. Fica expressamente ressalvado que a CONTRATADA é livre para prestar serviços de qualquer natureza a quaisquer outros contratantes não abrangidos por esta Cláusula, sem necessidade de autorização, comunicação ou anuência da CONTRATANTE.`
      : `${nNc}.3. Durante a vigência deste Contrato, a CONTRATADA obriga-se a não exercer, direta ou indiretamente, atividade que configure conflito de interesses com a CONTRATANTE, assim entendida a prestação de serviços de consultoria e execução comercial terceirizada a empresas concorrentes da CONTRATANTE nesse mesmo segmento de atuação. Fica expressamente ressalvado que a CONTRATADA é livre para prestar serviços de qualquer natureza a quaisquer outros contratantes não abrangidos por esta Cláusula, sem necessidade de autorização, comunicação ou anuência da CONTRATANTE.`,
    `${nNc}.4. Pelo prazo de 12 (doze) meses contados do término deste Contrato, a CONTRATADA obriga-se a não aliciar, contratar ou intermediar a contratação de sócios, empregados ou prestadores de serviços da CONTRATANTE, ressalvadas (i) as oportunidades decorrentes de anúncio dirigido ao público em geral e não voltado especificamente a pessoas vinculadas à CONTRATANTE, e (ii) as pessoas desligadas da CONTRATANTE há mais de 12 (doze) meses, sem qualquer envolvimento da CONTRATADA.`,
    // Não concorrência ampla sem contrapartida é nula. Se um dia for necessária,
    // vai por instrumento próprio e remunerada.
    `${nNc}.5. Eventual restrição de não concorrência ampla, para período posterior ao término deste Contrato, dependerá de instrumento próprio, com delimitação de prazo, território e atividade, e de compensação financeira mensal correspondente a, no mínimo, 50% (cinquenta por cento) da última remuneração mensal, paga durante todo o período de restrição, sob pena de ineficácia.`,
    `${nNc}.6. A violação de quaisquer das obrigações desta Cláusula sujeita a CONTRATADA a multa não compensatória equivalente a ${multa}, sem prejuízo da indenização por perdas e danos efetivamente comprovados e da rescisão imediata deste Contrato.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));
  n += 1;

  const nNat = n;
  b.push({ kind: 'heading', text: `${nNat}. NATUREZA DA RELAÇÃO E RESPONSABILIDADE` });
  [
    `${nNat}.1. As partes declaram, para todos os fins, que a presente relação é de natureza estritamente civil, regida pelos arts. 593 e seguintes do Código Civil, inexistindo subordinação jurídica, pessoalidade, habitualidade ou dependência econômica entre elas, na forma do art. 442-B da Consolidação das Leis do Trabalho.`,
    `${nNat}.2. A CONTRATADA declara, sob as penas da lei, que: (i) exerce atividade empresarial organizada, regularmente constituída e com objeto social compatível com os serviços ora contratados; (ii) mantém regularidade fiscal, tributária e previdenciária; (iii) dispõe de meios, estrutura e pessoal próprios para a execução dos serviços; e (iv) não está impedida de contratar com terceiros, ressalvada exclusivamente a vedação de conflito de interesses prevista na Cláusula ${nNc}.`,
    `${nNat}.3. A CONTRATADA é a única e exclusiva responsável pelos vínculos empregatícios e pelas obrigações trabalhistas, previdenciárias, fiscais, securitárias e de saúde e segurança relativas a seus sócios, empregados, prepostos e subcontratados, obrigando-se a manter a CONTRATANTE integralmente indene de quaisquer reclamações, autuações ou demandas a esse título.`,
    // O direito de regresso é o único mecanismo desta cláusula que produz efeito
    // prático real; a obrigação antiga de "pedir a exclusão da lide" não produzia.
    `${nNat}.3.1. Caso a CONTRATANTE venha a ser demandada, autuada ou condenada, ainda que subsidiária ou solidariamente, ao pagamento de verbas de responsabilidade da CONTRATADA, fica assegurado à CONTRATANTE o direito de regresso pela integralidade dos valores desembolsados, incluindo principal, correção monetária, juros, custas processuais, depósitos recursais e honorários advocatícios contratuais e sucumbenciais.`,
    `${nNat}.3.2. O direito de regresso previsto na Cláusula ${nNat}.3.1 poderá ser exercido, a critério da CONTRATANTE, mediante compensação com quaisquer créditos da CONTRATADA, retenção de pagamentos vincendos ou execução direta deste Contrato, que constitui, para esse fim, título executivo extrajudicial nos termos do art. 784, III, do Código de Processo Civil.`,
    `${nNat}.4. A CONTRATADA obriga-se a prestar à CONTRATANTE, no prazo de 5 (cinco) dias úteis contados da solicitação, as informações e os documentos necessários à sua defesa em qualquer demanda relacionada a esta contratação.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));
  n += 1;

  const nRes = n;
  b.push({ kind: 'heading', text: `${nRes}. RESCISÃO E LIMITAÇÃO DE RESPONSABILIDADE` });
  b.push({
    kind: 'paragraph',
    text: `${nRes}.1. Este Contrato poderá ser rescindido de pleno direito pela parte inocente, mediante notificação escrita, em caso de descumprimento de obrigação contratual relevante que não seja sanado no prazo de 10 (dez) dias contados do recebimento da notificação, ressalvadas as hipóteses das alíneas "b" e "c" abaixo, que autorizam a rescisão imediata:`,
  });
  [
    'a. descumprimento, por qualquer das partes, de obrigação contratual relevante;',
    'b. ausência de recolhimento, pela CONTRATADA, de tributos ou encargos relacionados à prestação dos serviços, bem como a inobservância da legislação trabalhista e previdenciária relativa a seus próprios sócios, empregados e subcontratados;',
    'c. comprovada má-fé, fraude, violação de confidencialidade ou infração a direitos de propriedade intelectual.',
  ].forEach((text) => b.push({ kind: 'item', text }));
  [
    `${nRes}.2. Este Contrato poderá ainda ser rescindido por interesse particular de qualquer das partes, mediante manifestação escrita com antecedência mínima de 30 (trinta) dias.`,
    `${nRes}.3. Ocorrendo a rescisão, a CONTRATADA receberá as importâncias a que tiver direito pelos serviços efetivamente prestados até a data da rescisão, incluindo entregas concluídas e ainda não faturadas, excluindo-se as parcelas vincendas.`,
    `${nRes}.4. Salvo nos casos de dolo, fraude, violação de confidencialidade ou infração a direitos de propriedade intelectual, a responsabilidade de cada parte perante a outra por perdas e danos decorrentes deste Contrato fica limitada ao valor total pago nos 6 (seis) meses anteriores ao evento que der causa à responsabilização, excluídos lucros cessantes e danos indiretos.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));
  if (isTech) {
    b.push({
      kind: 'paragraph',
      text: `${nRes}.5. Extinto este Contrato, por qualquer motivo, a CONTRATADA obriga-se a entregar à CONTRATANTE, no prazo de 10 (dez) dias, o código-fonte, a documentação técnica e os acessos relativos às soluções desenvolvidas, em formato que permita a continuidade da operação sem dependência da CONTRATADA.`,
    });
  }
  n += 1;

  const nDg = n;
  b.push({ kind: 'heading', text: `${nDg}. DISPOSIÇÕES GERAIS` });
  [
    `${nDg}.1. Política de Proteção e Privacidade de Dados. A assinatura do presente Contrato implica a ciência da CONTRATADA quanto ao inteiro teor da Política de Proteção e Privacidade de Dados da CONTRATANTE, que é parte deste instrumento.`,
    `${nDg}.2. Notificações. As notificações decorrentes deste Contrato deverão ser realizadas por escrito, remetidas às pessoas que este Contrato subscrevem, nos endereços indicados no preâmbulo, ou por e-mail.`,
    `${nDg}.3. Direito de imagem. A CONTRATANTE poderá, para fins comerciais, utilizar a imagem dos prepostos e representantes da CONTRATADA em suas redes sociais, site e demais materiais de comunicação, desde que previamente apresentados e aprovados pela CONTRATADA.`,
    `${nDg}.4. Renúncia. Não se presume a renúncia a qualquer dos direitos decorrentes do presente Contrato, de modo que nenhum atraso, omissão ou liberalidade no exercício de qualquer direito prejudicará tais direitos, nem constituirá novação, modificação de obrigações ou precedente para justificar outro inadimplemento ou atraso.`,
    `${nDg}.5. Validade. A invalidação ou nulidade, no todo ou em parte, de quaisquer das cláusulas deste Contrato não afetará as demais, que permanecerão válidas e eficazes. Ocorrendo a declaração de invalidade ou nulidade de qualquer cláusula, as partes se comprometem a negociar, no menor prazo possível, termos substitutos válidos que reflitam a intenção e o objetivo da cláusula invalidada.`,
    `${nDg}.6. Ulterioridade. O presente Contrato substitui e revoga todo e qualquer entendimento, verbal ou escrito, firmado anteriormente entre as partes a respeito do seu objeto.`,
    // Sem as duas testemunhas o art. 784, III do CPC não se cumpre e a cláusula
    // não produz efeito. Por isso o fecho traz os campos de assinatura delas.
    `${nDg}.7. Título executivo extrajudicial. Este Contrato constitui título executivo extrajudicial, nos termos do art. 784, III, do Código de Processo Civil, sendo assinado pelas partes e por 2 (duas) testemunhas.`,
    `${nDg}.8. Legislação aplicável. Este Contrato será regido e interpretado conforme as leis do Brasil.`,
    `${nDg}.9. Foro. As partes elegem o Foro da Comarca de Belo Horizonte, MG (Brasil), para dirimir quaisquer conflitos decorrentes deste Contrato, com renúncia expressa a qualquer outro.`,
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({
    kind: 'paragraph',
    text: 'Por estarem justas e contratadas, as partes assinam o presente Contrato em 2 (duas) vias de igual teor e forma, todas rubricadas e a última assinada, na presença das testemunhas abaixo.',
  });
  b.push({ kind: 'paragraph', text: `${ou(fields.cidadeAssinatura)}, ${dataPorExtenso(fields.dataAssinatura)}.` });

  // Anexo I: operacionaliza a Cláusula 1.2.
  b.push({ kind: 'pagebreak' });
  b.push({ kind: 'title', text: 'ANEXO I — MODELO DE ORDEM DE SERVIÇO' });
  b.push({
    kind: 'paragraph',
    text: `Contrato de referência: ${isTech ? 'Contrato de Prestação de Serviços de Consultoria e Desenvolvimento' : 'Contrato de Prestação de Serviços de Consultoria Comercial'} firmado em ${dataCurta(fields.dataAssinatura)} entre SalesOps Demo Ltda. e ${ou(fields.contratadaNome)}.`,
  });
  b.push({ kind: 'paragraph', text: 'Ordem de Serviço n°: ______ / __________' });
  b.push({ kind: 'paragraph', text: 'Período de apuração: ____ / ____ / ______ a ____ / ____ / ______' });
  [
    'Frente de atuação (Cláusula 1.1): ______________________________________________',
    'Escopo da entrega: ____________________________________________________________',
    'Entregáveis: __________________________________________________________________',
    'Critérios de aceite: __________________________________________________________',
    'Prazo acordado: _______________________________________________________________',
    'Observações: __________________________________________________________________',
  ].forEach((text) => b.push({ kind: 'item', text }));
  b.push({
    kind: 'paragraph',
    text: 'A presente Ordem de Serviço integra o Contrato de referência e constitui parâmetro objetivo de aferição das obrigações da CONTRATADA, nos termos da Cláusula 1.2. A forma, o método, o horário e o local de execução permanecem a critério exclusivo da CONTRATADA, nos termos da Cláusula 1.3.',
  });
  b.push({ kind: 'paragraph', text: 'Data: ____ / ____ / ______' });

  return b;
}

// ---------------------------------------------------------------------------
// Estágio
// ---------------------------------------------------------------------------

/** Objetivos de aprendizagem do Plano de Atividades, por área. */
const OBJETIVOS_COMERCIAL = [
  '2.1. Compreender a estrutura do mercado em que a UNIDADE CONCEDENTE atua, identificando atores, cadeias e fluxos comerciais.',
  '2.2. Desenvolver capacidade de pesquisa e de análise de mercado, elaborando estudos de setor e de concorrência.',
  '2.3. Praticar comunicação profissional em contexto de relacionamento institucional e comercial.',
  '2.4. Compreender os instrumentos documentais e operacionais que sustentam uma operação comercial.',
  '2.5. Compreender o processo de construção e de manutenção de relacionamento com clientes e parceiros.',
];

const OBJETIVOS_TECH = [
  '2.1. Compreender a arquitetura das soluções mantidas pela UNIDADE CONCEDENTE, identificando componentes, integrações e fluxos de dados.',
  '2.2. Desenvolver prática em versionamento, revisão de código e documentação técnica.',
  '2.3. Praticar a tradução de necessidades funcionais em especificações técnicas.',
  '2.4. Compreender os critérios de qualidade, teste e segurança aplicáveis às entregas de software.',
  '2.5. Compreender o ciclo de vida de uma entrega técnica, do levantamento à sustentação.',
];

const ATIVIDADES_COMERCIAL = [
  '3.1. Pesquisa e mapeamento de mercados de interesse da UNIDADE CONCEDENTE e de seus clientes, com elaboração de panoramas de setor e de concorrência.',
  '3.2. Elaboração de estudos e relatórios analíticos sobre oportunidades, barreiras e particularidades dos mercados pesquisados.',
  '3.3. Apoio à preparação de materiais de comunicação institucional e comercial, com acompanhamento do supervisor.',
  '3.4. Acompanhamento de interações com parceiros e clientes, com registro estruturado dos aprendizados.',
  '3.5. Apoio à organização e à conferência de documentação operacional, com finalidade de compreensão dos instrumentos utilizados.',
  '3.6. Participação em reuniões internas de análise e de planejamento, com elaboração de memórias e sínteses.',
  '3.7. Elaboração dos relatórios semestrais de atividades exigidos pela Instituição de Ensino.',
];

const ATIVIDADES_TECH = [
  '3.1. Leitura e análise da base de código existente, com elaboração de notas de compreensão sob orientação do supervisor.',
  '3.2. Implementação de ajustes e melhorias de baixa complexidade, sempre sob revisão de código do supervisor.',
  '3.3. Elaboração e manutenção de documentação técnica das soluções estudadas.',
  '3.4. Apoio à escrita de testes automatizados e à verificação de qualidade das entregas.',
  '3.5. Acompanhamento de rotinas de integração e de tratamento de dados, com registro estruturado dos aprendizados.',
  '3.6. Participação em reuniões técnicas de alinhamento, com elaboração de memórias e sínteses.',
  '3.7. Elaboração dos relatórios semestrais de atividades exigidos pela Instituição de Ensino.',
];

/**
 * Termo de Compromisso de Estágio (Lei 11.788/2008).
 *
 * NÃO é variação do contrato de prestação de serviços: estágio é ato educativo
 * escolar supervisionado, não gera vínculo apenas enquanto os requisitos do
 * art. 3º forem cumpridos, e se firma entre três partes.
 */
function buildEstagio(fields: ContractFields): ContractBlock[] {
  const e = fields.estagio;
  const isTech = fields.role === 'tech';
  const obrigatorio = e?.modalidade === 'obrigatorio';
  const b: ContractBlock[] = [];
  const inicio = fields.dataInicio || fields.dataAssinatura;
  // Término informado manda; sem ele, cai no padrão de 1 ano.
  const termino = e?.dataTermino || estagioDataTermino(inicio);
  const periodicidade = e?.periodicidadeBolsa === 'trimestral' ? 'trimestre' : 'mês';

  b.push({ kind: 'title', text: 'TERMO DE COMPROMISSO DE ESTÁGIO' });
  b.push({
    kind: 'paragraph',
    text: `Pelo presente instrumento, firmado nos termos da Lei n° 11.788, de 25 de setembro de 2008, as partes abaixo qualificadas celebram o presente Termo de Compromisso de Estágio ${obrigatorio ? 'OBRIGATÓRIO' : 'NÃO OBRIGATÓRIO'}:`,
  });
  b.push({ kind: 'paragraph', text: `UNIDADE CONCEDENTE: ${CONTRATANTE};` });
  b.push({
    kind: 'paragraph',
    text: `INSTITUIÇÃO DE ENSINO: ${ou(e?.instituicaoNome)}, inscrita no CNPJ sob o n° ${ou(e?.instituicaoCnpj)}, com sede em ${ou(e?.instituicaoEndereco)}, neste ato representada na forma de seus atos constitutivos;`,
  });
  b.push({
    kind: 'paragraph',
    text: `ESTAGIÁRIO(A): ${ou(fields.contratadaNome)}, inscrito(a) no CPF sob o n° ${ou(fields.contratadaCnpj)}, residente e domiciliado(a) em ${ou(fields.contratadaEndereco)}, regularmente matriculado(a) e com frequência efetiva no curso de ${ou(e?.curso)}, sob a matrícula n° ${ou(e?.matricula)}, da Instituição de Ensino acima qualificada.`,
  });
  b.push({ kind: 'paragraph', text: 'As partes têm entre si justo e acordado o que segue.' });

  b.push({ kind: 'heading', text: '1. DO OBJETO E DA NATUREZA DO ESTÁGIO' });
  [
    `1.1. O presente Termo tem por objeto formalizar o estágio ${obrigatorio ? 'obrigatório' : 'não obrigatório'} do(a) ESTAGIÁRIO(A) junto à UNIDADE CONCEDENTE, na condição de ato educativo escolar supervisionado, com o objetivo de propiciar a preparação para o trabalho produtivo e a contextualização curricular, nos termos do art. 1° da Lei n° 11.788/2008.`,
    '1.2. As atividades a serem desenvolvidas constam do Plano de Atividades elaborado de comum acordo entre as três partes, que integra este Termo como Anexo I e será incorporado por aditivos à medida que for avaliado, progressivamente, o desempenho do(a) ESTAGIÁRIO(A), na forma do parágrafo único do art. 7° da Lei n° 11.788/2008.',
    '1.3. As atividades do estágio são compatíveis com aquelas previstas no Plano de Atividades e com o curso em que o(a) ESTAGIÁRIO(A) está matriculado(a), sendo vedada a atribuição de tarefas estranhas ao Plano de Atividades ou sem correlação com a formação acadêmica do(a) ESTAGIÁRIO(A).',
    '1.4. O estágio não cria vínculo empregatício de qualquer natureza, nos termos do art. 3° da Lei n° 11.788/2008, desde que observados os requisitos legais e as obrigações previstas neste Termo.',
    '1.4.1. As partes reconhecem que o descumprimento de qualquer dos requisitos do art. 3° da Lei n° 11.788/2008 ou de qualquer obrigação contida neste Termo caracteriza vínculo de emprego do(a) ESTAGIÁRIO(A) com a UNIDADE CONCEDENTE, para todos os fins da legislação trabalhista e previdenciária.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '2. DA VIGÊNCIA' });
  [
    `2.1. O estágio terá início em ${dataPorExtenso(inicio)} e término em ${dataPorExtenso(termino)}, podendo ser prorrogado por aditivo, observado o limite de 2 (dois) anos na mesma UNIDADE CONCEDENTE, salvo quando se tratar de estagiário com deficiência, na forma do art. 11 da Lei n° 11.788/2008.`,
    '2.2. O estágio será automaticamente extinto, independentemente de aviso ou notificação, nas hipóteses de conclusão, abandono, trancamento ou desligamento do(a) ESTAGIÁRIO(A) do curso ou da Instituição de Ensino.',
    '2.3. Qualquer das partes poderá denunciar este Termo a qualquer tempo, unilateralmente e sem ônus ou penalidade, mediante comunicação escrita com antecedência de 5 (cinco) dias.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '3. DA JORNADA E DO REGIME DE ATIVIDADES' });
  [
    `3.1. A jornada de atividades do estágio é de ${ou(e?.jornadaDiaria)} (${e?.jornadaDiaria ? inteiroPorExtenso(e.jornadaDiaria) : '____'}) horas diárias e ${ou(e?.jornadaSemanal)} (${e?.jornadaSemanal ? inteiroPorExtenso(e.jornadaSemanal) : '____'}) horas semanais, definida de comum acordo entre as partes e compatível com o horário escolar do(a) ESTAGIÁRIO(A), observados os limites do art. 10 da Lei n° 11.788/2008.`,
    '3.2. Nos períodos de avaliação de aprendizagem da Instituição de Ensino, a carga horária do estágio será reduzida pelo menos à metade, mediante comunicação prévia do(a) ESTAGIÁRIO(A), para garantir o seu bom desempenho escolar.',
    '3.3. Não será exigida atividade em horário que conflite ou prejudique a frequência às aulas.',
    // Meta individual de venda é o indicador que mais descaracteriza estágio.
    // A vedação expressa protege a empresa.
    `3.4. O estágio não se sujeita a metas individuais de produção, a cobrança de resultado, a remuneração variável por ${isTech ? 'entrega concluída' : 'venda realizada'}, a comissão ou a qualquer forma de contraprestação vinculada a desempenho individual de natureza produtiva, observando-se estritamente o Plano de Atividades (Anexo I).`,
    '3.5. As atividades serão desenvolvidas em regime remoto, cabendo ao(à) ESTAGIÁRIO(A) organizar seu local de trabalho, sem prejuízo do acompanhamento e da supervisão previstos na Cláusula 7.',
    '3.5.1. O regime remoto não afasta o dever de acompanhamento efetivo do estágio, que será realizado por meio de reuniões periódicas de orientação, feedback documentado e vistos nos relatórios de atividades, na forma da Cláusula 7.3.1.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '4. DA BOLSA, DO AUXÍLIO-TRANSPORTE E DA BOLSA COMPLEMENTAR DE DESEMPENHO' });
  [
    `4.1. A UNIDADE CONCEDENTE pagará ao(à) ESTAGIÁRIO(A) bolsa mensal no valor de ${dinheiro(fields.valorMensal)}, até o 5° (quinto) dia útil do mês subsequente ao vencido, mediante depósito em conta de titularidade do(a) ESTAGIÁRIO(A).`,
    obrigatorio
      ? '4.2. As partes registram que, por se tratar de estágio obrigatório, a concessão de bolsa é facultativa por lei, sendo aqui pactuada por liberalidade da UNIDADE CONCEDENTE, o que não altera a natureza do estágio.'
      : '4.2. A concessão de bolsa é compulsória por se tratar de estágio não obrigatório, na forma do art. 12 da Lei n° 11.788/2008.',
    // A lei trata bolsa e auxílio-transporte como duas obrigações separadas.
    // Embutir um no outro era o item de maior risco isolado do documento.
    '4.2.1. As partes registram que o estágio é desenvolvido integralmente em regime remoto, conforme a Cláusula 3.5, inexistindo deslocamento habitual entre a residência do(a) ESTAGIÁRIO(A) e as dependências da UNIDADE CONCEDENTE, razão pela qual não há despesa de transporte a ser custeada em caráter ordinário.',
    // Sem valor informado o auxílio vira reembolso do custo efetivo. Apagar a
    // cláusula não é opção: o art. 12 torna o auxílio compulsório no estágio
    // não obrigatório, e o buraco apareceria justo na hipótese em que existe
    // despesa. E "R$ [•]" num termo assinado é pior que qualquer das duas.
    `4.2.2. Sempre que a UNIDADE CONCEDENTE convocar o(a) ESTAGIÁRIO(A) para atividade presencial, ser-lhe-á pago auxílio-transporte ${
      e?.auxilioTransporte && e.auxilioTransporte > 0
        ? `no valor de ${dinheiro(e.auxilioTransporte)} por dia de comparecimento`
        : 'correspondente ao custo efetivo do deslocamento, mediante comprovação'
    }, em rubrica própria e discriminada, pago junto com a bolsa do mês subsequente, na forma do art. 12 da Lei n° 11.788/2008.`,
    '4.2.3. A bolsa prevista na Cláusula 4.1 e o auxílio-transporte previsto na Cláusula 4.2.2 são parcelas autônomas, não se admitindo compensação ou pagamento conjunto sem discriminação.',
    '4.3. A eventual concessão de benefícios relacionados a transporte, alimentação e saúde, entre outros, não caracteriza vínculo empregatício, nos termos do art. 12, §1°, da Lei n° 11.788/2008.',
    '4.4. O(A) ESTAGIÁRIO(A) não é segurado obrigatório da Previdência Social, podendo inscrever-se e contribuir como segurado facultativo, na forma do art. 12, §2°, da Lei n° 11.788/2008.',
    '4.5. Além da bolsa prevista na Cláusula 4.1, a UNIDADE CONCEDENTE poderá conceder ao(à) ESTAGIÁRIO(A) bolsa complementar de desempenho, a título de outra forma de contraprestação acordada na forma do art. 12, caput, da Lei n° 11.788/2008.',
    '4.5.1. A bolsa complementar tem natureza pedagógica e de incentivo, e seu pagamento decorre da avaliação conjunta de: (i) evolução do(a) ESTAGIÁRIO(A) nos objetivos de aprendizagem definidos no Plano de Atividades (Anexo I), aferida pelo supervisor indicado na Cláusula 7.3; e (ii) resultado coletivo da UNIDADE CONCEDENTE ou da equipe na qual o estágio é desenvolvido no período de apuração.',
    // A palavra "comissão" descaracterizaria o estágio. A bolsa complementar
    // permite bonificar sem cair nisso — desde que ninguém a chame de comissão.
    `4.5.2. A bolsa complementar não corresponde a comissão, percentual, prêmio de produção ou qualquer contraprestação vinculada a ${isTech ? 'entregas individualmente concluídas' : 'vendas individualmente realizadas'} pelo(a) ESTAGIÁRIO(A), não estando o estágio sujeito a metas individuais de produção nem a qualquer forma de cobrança de resultado.`,
    `4.5.3. O valor da bolsa complementar em cada período de apuração não excederá 30% (trinta por cento) do valor da bolsa prevista na Cláusula 4.1, será apurado a cada ${periodicidade} e pago em rubrica própria e discriminada.`,
    '4.5.4. A bolsa complementar tem caráter eventual e não habitual, não gera direito adquirido, não integra a bolsa para nenhum efeito e sua não concessão em qualquer período não configura redução ou descumprimento contratual.',
    '4.5.5. Em nenhuma hipótese haverá redução, desconto ou compensação sobre a bolsa prevista na Cláusula 4.1 em razão de desempenho.',
    '4.5.6. A concessão da bolsa complementar será formalizada em registro escrito assinado pelo supervisor indicado na Cláusula 7.3, do qual constarão o período de apuração, a avaliação do desempenho pedagógico e o valor concedido, documento que ficará arquivado junto a este Termo.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '5. DO RECESSO' });
  [
    '5.1. É assegurado ao(à) ESTAGIÁRIO(A) período de recesso de 30 (trinta) dias a cada 12 (doze) meses de estágio, a ser gozado preferencialmente durante as férias escolares, na forma do art. 13 da Lei n° 11.788/2008.',
    '5.2. O recesso será remunerado, uma vez que o estágio é remunerado por bolsa.',
    '5.3. Sendo o estágio de duração inferior a 12 (doze) meses, os dias de recesso serão concedidos de maneira proporcional.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '6. DO SEGURO CONTRA ACIDENTES PESSOAIS' });
  [
    obrigatorio
      ? '6.1. A contratação do seguro contra acidentes pessoais em favor do(a) ESTAGIÁRIO(A) poderá ser assumida pela Instituição de Ensino, na forma do parágrafo único do art. 9° da Lei n° 11.788/2008, cabendo à UNIDADE CONCEDENTE exigir a respectiva comprovação.'
      : '6.1. A UNIDADE CONCEDENTE contratará, em favor do(a) ESTAGIÁRIO(A), seguro contra acidentes pessoais, com apólice compatível com os valores de mercado, na forma do art. 9°, IV, da Lei n° 11.788/2008.',
    `6.2. Seguradora: ${ou(e?.seguradora)}. Apólice n°: ${ou(e?.apolice)}.`,
    // Exigência legal frequentemente descumprida na prática: a apólice costuma
    // ser esquecida justamente no recesso.
    '6.3. A UNIDADE CONCEDENTE manterá a apólice vigente durante todo o período do estágio, inclusive durante o recesso previsto na Cláusula 5, e comunicará à Instituição de Ensino qualquer alteração de seguradora ou de número de apólice.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '7. DA SUPERVISÃO E DO ACOMPANHAMENTO' });
  [
    '7.1. A UNIDADE CONCEDENTE enviará à Instituição de Ensino, com periodicidade mínima de 6 (seis) meses, relatório de atividades, com vista obrigatória ao(à) ESTAGIÁRIO(A).',
    '7.2. Por ocasião do desligamento, a UNIDADE CONCEDENTE entregará termo de realização do estágio, com indicação resumida das atividades desenvolvidas, dos períodos e da avaliação de desempenho.',
    `7.3. A UNIDADE CONCEDENTE indica como supervisor do estágio ${ou(e?.supervisorNome)}, ocupante do cargo de ${ou(e?.supervisorCargo)}, o qual possui formação ou experiência profissional na área de conhecimento desenvolvida no curso do(a) ESTAGIÁRIO(A), consistente em ${ou(e?.supervisorExperiencia)}, na forma do art. 9°, III, da Lei n° 11.788/2008.`,
    '7.3.1. O supervisor acompanhará diretamente a execução do Plano de Atividades, realizará reuniões periódicas de orientação e feedback com o(a) ESTAGIÁRIO(A), e aporá seu visto nos relatórios de atividades encaminhados à Instituição de Ensino.',
    '7.3.2. A UNIDADE CONCEDENTE declara que o supervisor ora indicado orienta, simultaneamente, no máximo 10 (dez) estagiários, observado o limite do art. 9°, III, da Lei n° 11.788/2008.',
    `7.3.3. A Instituição de Ensino indica como professor(a) orientador(a) ${ou(e?.professorOrientador)}, a quem compete o acompanhamento efetivo do estágio, mediante vistos nos relatórios periódicos e menção de aprovação final, na forma do art. 3°, §1°, da Lei n° 11.788/2008.`,
    '7.3.4. A substituição do supervisor ou do professor orientador será comunicada por escrito às demais partes no prazo de 10 (dez) dias, dispensado aditivo.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '8. DAS OBRIGAÇÕES DA UNIDADE CONCEDENTE' });
  b.push({ kind: 'paragraph', text: '8.1. São obrigações da UNIDADE CONCEDENTE, sem prejuízo das demais previstas neste Termo e na legislação:' });
  [
    '8.1.1. Ofertar condições que proporcionem ao(à) ESTAGIÁRIO(A) atividades de aprendizagem social, profissional e cultural, inclusive no regime remoto previsto na Cláusula 3.5.',
    '8.1.2. Zelar pelo cumprimento deste Termo e do Plano de Atividades.',
    '8.1.3. Manter à disposição da fiscalização os documentos que comprovem a relação de estágio, incluindo os registros de supervisão e os comprovantes de pagamento discriminados por rubrica.',
    '8.1.4. Aplicar ao(à) ESTAGIÁRIO(A) a legislação relacionada à saúde e segurança no trabalho, na forma do art. 14 da Lei n° 11.788/2008.',
    '8.1.5. Não exigir atividades incompatíveis com o Plano de Atividades ou com o curso.',
    '8.1.6. Manter supervisor indicado na forma da Cláusula 7.3 durante toda a vigência do estágio, promovendo sua substituição imediata em caso de impedimento.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '9. DAS OBRIGAÇÕES DA INSTITUIÇÃO DE ENSINO' });
  b.push({ kind: 'paragraph', text: '9.1. São obrigações da Instituição de Ensino, sem prejuízo das demais previstas neste Termo e na legislação:' });
  [
    '9.1.1. Avaliar as instalações da UNIDADE CONCEDENTE e a sua adequação à formação cultural e profissional do(a) ESTAGIÁRIO(A).',
    '9.1.2. Exigir do(a) ESTAGIÁRIO(A) a apresentação periódica, em prazo não superior a 6 (seis) meses, de relatório das atividades.',
    '9.1.3. Zelar pelo cumprimento deste Termo, reorientando o(a) ESTAGIÁRIO(A) para outro local em caso de descumprimento de suas normas.',
    '9.1.4. Comunicar à UNIDADE CONCEDENTE, no início do período letivo, as datas de realização de avaliações escolares ou acadêmicas.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '10. DAS OBRIGAÇÕES DO(A) ESTAGIÁRIO(A)' });
  b.push({ kind: 'paragraph', text: '10.1. São obrigações do(a) ESTAGIÁRIO(A), sem prejuízo das demais previstas neste Termo e na legislação:' });
  [
    '10.1.1. Cumprir o Plano de Atividades, com zelo, assiduidade e responsabilidade.',
    '10.1.2. Observar as normas internas da UNIDADE CONCEDENTE, especialmente as de saúde, segurança e conduta.',
    '10.1.3. Manter frequência e desempenho regulares no curso, comunicando de imediato qualquer alteração na sua situação acadêmica.',
    '10.1.4. Elaborar e entregar os relatórios de atividades nos prazos estabelecidos.',
    '10.1.5. Comunicar previamente os períodos de avaliação escolar, para fins da redução de jornada prevista na Cláusula 3.2.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '11. DO SIGILO E DA PROTEÇÃO DE DADOS' });
  [
    '11.1. O(A) ESTAGIÁRIO(A) obriga-se a manter sigilo sobre as informações confidenciais a que tiver acesso em razão do estágio, abstendo-se de divulgá-las ou utilizá-las para finalidade estranha ao Plano de Atividades, obrigação que subsiste por 5 (cinco) anos após o término do estágio.',
    '11.2. Os dados pessoais tratados em razão deste Termo observarão a Lei n° 13.709/2018 (Lei Geral de Proteção de Dados Pessoais), limitando-se às finalidades da relação de estágio.',
    '11.3. Os trabalhos, criações e materiais produzidos pelo(a) ESTAGIÁRIO(A) no âmbito do Plano de Atividades pertencem à UNIDADE CONCEDENTE, resguardados os direitos morais de autor, que são inalienáveis e irrenunciáveis.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({ kind: 'heading', text: '12. DAS DISPOSIÇÕES GERAIS' });
  [
    '12.1. Este Termo poderá ser alterado por aditivo firmado pelas três partes, especialmente quanto ao Plano de Atividades, à jornada, à vigência e ao valor da bolsa.',
    '12.2. Aplica-se ao presente Termo, no que couber, a Lei n° 11.788/2008 e a legislação correlata.',
    '12.3. As partes elegem o Foro da Comarca de Belo Horizonte, MG (Brasil), para dirimir quaisquer conflitos decorrentes deste Termo, com renúncia expressa a qualquer outro.',
  ].forEach((text) => b.push({ kind: 'paragraph', text }));

  b.push({
    kind: 'paragraph',
    text: 'E, por estarem de acordo, as partes assinam o presente Termo de Compromisso de Estágio em 3 (três) vias de igual teor e forma, juntamente com o Plano de Atividades que o integra.',
  });
  b.push({ kind: 'paragraph', text: `${ou(fields.cidadeAssinatura)}, ${dataPorExtenso(fields.dataAssinatura)}.` });

  // Anexo I: sem Plano de Atividades assinado pelas três partes o estágio é
  // irregular, e é nele que se demonstra a compatibilidade entre tarefas e curso.
  b.push({ kind: 'pagebreak' });
  b.push({ kind: 'title', text: 'ANEXO I — PLANO DE ATIVIDADES' });
  [
    `Estagiário(a): ${ou(fields.contratadaNome)}`,
    `Curso: ${ou(e?.curso)}, ${ou(e?.instituicaoNome)}`,
    `Supervisor na Unidade Concedente: ${ou(e?.supervisorNome)}`,
    `Professor(a) orientador(a): ${ou(e?.professorOrientador)}`,
    `Vigência: ${dataCurta(inicio)} a ${dataCurta(termino)}`,
    'Regime: remoto',
    `Carga horária: ${ou(e?.jornadaDiaria)} horas diárias, ${ou(e?.jornadaSemanal)} horas semanais`,
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '1. Objetivo pedagógico do estágio' });
  b.push({
    kind: 'paragraph',
    text: isTech
      ? '1.1. Proporcionar ao(à) ESTAGIÁRIO(A) a contextualização curricular do seu curso em ambiente real de desenvolvimento de software, mediante a compreensão prática da construção, da manutenção e da sustentação de soluções técnicas, dos critérios de qualidade aplicáveis e do trabalho coordenado em equipe técnica.'
      : '1.1. Proporcionar ao(à) ESTAGIÁRIO(A) a contextualização curricular do seu curso em ambiente empresarial real, mediante a compreensão prática das dinâmicas de relacionamento comercial, dos aspectos de análise de mercado e dos instrumentos operacionais que sustentam a atividade da UNIDADE CONCEDENTE.',
  });

  b.push({ kind: 'heading', text: '2. Objetivos de aprendizagem' });
  (isTech ? OBJETIVOS_TECH : OBJETIVOS_COMERCIAL).forEach((text) => b.push({ kind: 'item', text }));
  b.push({
    kind: 'paragraph',
    text: 'Parágrafo único. Os objetivos acima correlacionam-se às disciplinas do curso indicado no preâmbulo deste Anexo, cabendo ao(à) professor(a) orientador(a) atestar a compatibilidade na forma da Cláusula 7.3.3 do Termo.',
  });

  b.push({ kind: 'heading', text: '3. Atividades a serem desenvolvidas' });
  (isTech ? ATIVIDADES_TECH : ATIVIDADES_COMERCIAL).forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '4. Atividades expressamente vedadas' });
  [
    // No comercial a meta proibida é de venda; no tech, de entrega. O risco
    // é o mesmo: cobrança de resultado descaracteriza o ato educativo.
    `4.1. Atribuição de metas individuais de ${isTech ? 'entrega, de chamados ou de pontos de história' : 'vendas'}, de quotas de produção ou de indicadores de cobrança de resultado.`,
    '4.2. Execução de tarefas de natureza meramente operacional ou repetitiva sem correlação com os objetivos de aprendizagem previstos no item 2.',
    '4.3. Substituição de empregado ou prestador de serviços da UNIDADE CONCEDENTE em função permanente.',
    '4.4. Atividades em horário que conflite com a frequência às aulas.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'heading', text: '5. Forma de acompanhamento e avaliação' });
  [
    '5.1. Reunião individual de orientação e feedback com o supervisor, com periodicidade mínima quinzenal, registrada por escrito.',
    '5.2. Relatório de atividades elaborado pelo(a) ESTAGIÁRIO(A) e submetido ao supervisor e à Instituição de Ensino a cada 6 (seis) meses, no máximo.',
    '5.3. Avaliação de desempenho pedagógico pelo supervisor a cada período de apuração, servindo de base à bolsa complementar prevista na Cláusula 4.5 do Termo.',
  ].forEach((text) => b.push({ kind: 'item', text }));

  b.push({ kind: 'paragraph', text: `${ou(fields.cidadeAssinatura)}, ${dataPorExtenso(fields.dataAssinatura)}.` });

  return b;
}

export function buildContract(fields: ContractFields): ContractBlock[] {
  // Estágio segue outra lei e outra lógica — não é variação do contrato de PJ.
  return fields.contractType === 'estagio' ? buildEstagio(fields) : buildPj(fields);
}
