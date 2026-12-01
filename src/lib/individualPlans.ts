/**
 * Oferta de assinatura individual — a vitrine de quem usa e-mail pessoal.
 *
 * POR QUE ESTE ARQUIVO EXISTE
 * ---------------------------
 * `public.plans` guarda o catálogo INSTITUCIONAL (Comunidade R$ 149, Escola
 * R$ 299, Rede R$ 699). Aquela tabela tem `setup_fee_cents`, `max_units`,
 * `max_active_students` — faz sentido para escola, não para uma pessoa física.
 * Reaproveitar aqueles planos para pessoa física seria cobrar R$ 149/mês de
 * um aluno.
 *
 * Em vez de criar tabela nova (o pedido é não mexer no banco sem necessidade
 * comprovada), a oferta individual fica aqui, em um único lugar. Mudar preço é
 * mudar um número neste arquivo — não há valor espalhado por componente.
 *
 * RELAÇÃO COM O BANCO
 * -------------------
 * `user_subscriptions.plan_id` é FK para `plans(id)`. Como a oferta individual
 * não é uma linha de `plans`, o `plan_id` gravado é o plano institucional de
 * referência (`PLANO_REFERENCIA_ID`). O VÍNCULO COMERCIAL REAL, com o preço
 * efetivamente cobrado, vai em `metadata` da assinatura — é isso que a tela de
 * assinatura lê. Nenhuma coluna nova foi necessária.
 *
 * Nenhum valor sai daqui para o servidor como fonte de verdade de cobrança:
 * quem calcula o valor a cobrar é a Edge Function `billing-api`, a partir
 * desta mesma tabela (`PRECOS_INDIVIDUAIS_CENTS`), para o cliente não poder
 * mandar um preço menor. Este arquivo é a referência compartilhada.
 */

/** Plano de referência em `public.plans` para o vínculo de FK. */
export const PLANO_REFERENCIA_ID = "escola";

export type CicloCobranca = "monthly" | "annual";
export type IdPlanoIndividual = "gratuito" | "mensal" | "anual";

export interface OfertaIndividual {
  id: IdPlanoIndividual;
  nome: string;
  /** Preço em centavos no ciclo do plano. */
  precoCents: number;
  ciclo: CicloCobranca | null;
  /** Texto do preço já formatado para o card ("R$ 9,90/mês"). */
  precoLabel: string;
  resumo: string;
  beneficios: string[];
  /** Rótulo do botão de ação. */
  acao: string;
}

/**
 * Preços da assinatura individual, em centavos.
 *
 * Única fonte para a tela. Se o valor mudar, muda aqui e a tela inteira
 * acompanha — card, etapa de pagamento e resumo da contratação.
 */
export const PRECOS_INDIVIDUAIS_CENTS = {
  mensal: 990,
  anual: 9990,
} as const;

/**
 * A IA é gratuita para todo mundo, sempre.
 *
 * Esta constante existe para que a regra tenha um nome no código. Ela não pode
 * virar `false` sem reescrever os lugares que a consultam — é de propósito:
 * a gratuidade da IA é decisão de produto, não um acidente de configuração.
 */
export const IA_SEMPRE_GRATUITA = true;

export const OFERTAS_INDIVIDUAIS: OfertaIndividual[] = [
  {
    id: "gratuito",
    nome: "IA Gratuita",
    precoCents: 0,
    ciclo: null,
    precoLabel: "R$ 0,00",
    resumo: "Para quem só quer usar o Assistente Elo.",
    beneficios: [
      "Assistente Elo (inteligência artificial) liberado",
      "Ferramentas de IA do eloEscola, sem limite de plano",
      "Acesso permanente, sem cartão e sem assinatura",
      "Não exige contratar nenhum plano",
    ],
    acao: "ACESSAR IA GRATUITAMENTE",
  },
  {
    id: "mensal",
    nome: "Mensal",
    precoCents: PRECOS_INDIVIDUAIS_CENTS.mensal,
    ciclo: "monthly",
    precoLabel: "R$ 9,90/mês",
    resumo: "Para usar o eloEscola completo, mês a mês.",
    beneficios: [
      "Funcionalidades gerais que exigem assinatura",
      "Recursos e módulos existentes liberados pelo plano",
      "Assistente Elo (IA) sem cobrança adicional",
      "Cancele quando quiser, sem multa",
    ],
    acao: "ASSINAR PLANO MENSAL",
  },
  {
    id: "anual",
    nome: "Anual",
    precoCents: PRECOS_INDIVIDUAIS_CENTS.anual,
    ciclo: "annual",
    precoLabel: "R$ 99,90/ano",
    resumo: "Doze meses com desconto sobre o mensal.",
    beneficios: [
      "Funcionalidades gerais que exigem assinatura",
      "Recursos e módulos existentes liberados pelo plano",
      "Assistente Elo (IA) sem cobrança adicional",
      `Economia de ${formatarReais(PRECOS_INDIVIDUAIS_CENTS.mensal * 12 - PRECOS_INDIVIDUAIS_CENTS.anual)} em 12 meses`,
    ],
    acao: "ASSINAR PLANO ANUAL",
  },
];

/** Formata centavos em real. Duplicado mínimo de `formatBRL` para este módulo
 *  não depender do bundle de assinatura institucional. */
export function formatarReais(cents: number): string {
  return (Number(cents) || 0) / 100 === 0
    ? "R$ 0,00"
    : (Number(cents) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Oferta pelo id — nunca devolve `undefined` para id conhecido. */
export function ofertaPorId(id: IdPlanoIndividual): OfertaIndividual {
  return OFERTAS_INDIVIDUAIS.find((o) => o.id === id) ?? OFERTAS_INDIVIDUAIS[0];
}

/**
 * Instituições e meios de pagamento apresentados na etapa de escolha.
 *
 * NENHUMA destas opções é uma integração de pagamento automatizada. São a
 * forma que o usuário escolhe para pagar; a confirmação é manual, pela equipe,
 * até existir integração com credencial. Ver `docs/PAGAMENTOS.md`.
 *
 * MERCADO PAGO FOI RETIRADO (rodada 53, pedido do usuário: "nao consigo a api
 * dele"). Era a única das cinco com código de integração pronto no projeto
 * (`_shared/mercadopago.ts` + `billing-webhook`). O código do provedor NÃO foi
 * apagado: continua servindo o fluxo institucional e pode ser reativado aqui
 * bastando devolver a entrada nesta lista e configurar o token. Remover a
 * opção da tela é decisão de produto; apagar a integração seria destruir
 * trabalho que volta a ser útil se a credencial aparecer.
 *
 * A marca é desenhada com as iniciais e a cor de cada instituição, sem baixar
 * logotipo de terceiro: usar arquivo de marca sem licença no repositório é
 * problema jurídico, e a identidade visual do app não muda por isso.
 */
export interface MeioPagamento {
  id: "santander" | "inter" | "picpay" | "nubank";
  nome: string;
  /** Iniciais exibidas no selo (sem baixar logotipo de terceiro). */
  sigla: string;
  /** Cor de fundo do selo. */
  cor: string;
  /** Cor do texto sobre o selo. */
  corTexto: string;
  descricao: string;
}

export const MEIOS_DE_PAGAMENTO: MeioPagamento[] = [
  {
    id: "santander",
    nome: "Santander",
    sigla: "S",
    cor: "#EC0000",
    corTexto: "#FFFFFF",
    descricao: "Débito automático ou transferência",
  },
  {
    id: "inter",
    nome: "Banco Inter",
    sigla: "IN",
    cor: "#FF7A00",
    corTexto: "#FFFFFF",
    descricao: "Pix ou boleto",
  },
  {
    id: "picpay",
    nome: "PicPay",
    sigla: "PP",
    cor: "#21C25E",
    corTexto: "#FFFFFF",
    descricao: "Pix ou saldo PicPay",
  },
  {
    id: "nubank",
    nome: "Nubank",
    sigla: "NU",
    cor: "#820AD1",
    corTexto: "#FFFFFF",
    descricao: "Cartão de crédito ou Pix",
  },
];
