/**
 * Classificação de conta por domínio de e-mail — a base do controle de acesso.
 *
 * DUAS CATEGORIAS, UMA REGRA
 * --------------------------
 * - **Institucional**: e-mail terminado em `@escola.pr.gov.br`. Acesso liberado,
 *   sem plano.
 * - **Pessoal**: qualquer outro e-mail. Só entra com assinatura ativa e
 *   pagamento confirmado.
 *
 * POR QUE ISSO MORA AQUI
 * ----------------------
 * A regra é usada em três lugares (entrada no app, guarda de rotas e filtro do
 * painel administrativo). Se cada um tivesse a sua cópia, uma delas ficaria
 * para trás — foi o que já aconteceu com o cálculo da tela inicial, que existia
 * duplicado em `App.tsx` e no `popstate`.
 *
 * Sem dependência de React e sem I/O: só classificação. Quem consulta o banco é
 * `accountAccessService.ts`.
 */

/** Domínio institucional reconhecido. Comparado sempre em minúsculas. */
export const DOMINIO_INSTITUCIONAL = "@escola.pr.gov.br";

export type CategoriaConta =
  /** Conta institucional: acesso liberado, sem plano. */
  | "estudante"
  /** Conta pessoal com assinatura ativa e pagamento confirmado. */
  | "pagante"
  /** Conta pessoal sem assinatura vigente: acesso bloqueado até contratar. */
  | "sem_assinatura";

/**
 * `true` quando o e-mail termina exatamente em `@escola.pr.gov.br`.
 *
 * Detalhes que evitam erro de classificação:
 * - compara em minúsculas (o Google devolve o e-mail como o usuário digitou);
 * - usa `endsWith`, nunca `includes`: `escola.pr.gov.br@gmail.com` NÃO é
 *   institucional, e `aluno@escola.pr.gov.br.fake.com` também não;
 * - exige que exista algo antes do `@` (um e-mail só com o domínio não é
 *   endereço válido).
 */
export function ehEmailInstitucional(email: string | null | undefined): boolean {
  const alvo = (email || "").trim().toLowerCase();
  if (!alvo.endsWith(DOMINIO_INSTITUCIONAL)) return false;
  const local = alvo.slice(0, alvo.length - DOMINIO_INSTITUCIONAL.length);
  return local.length > 0 && !local.includes("@");
}

/** Assinatura no formato que a classificação precisa enxergar. */
export interface AssinaturaParaClassificar {
  status: "trialing" | "active" | "past_due" | "canceled" | "expired";
  /**
   * Fim do período pago. Obrigatório para `active`: uma assinatura "ativa"
   * com período vencido não libera acesso.
   */
  currentPeriodEnd: string | null;
  /** Só vale durante o teste: fim do período de teste. */
  trialEndsAt?: string | null;
}

/**
 * A assinatura libera acesso AGORA?
 *
 * Regra deliberadamente restritiva:
 * - `active` só libera com período vigente. Se `current_period_end` passou, o
 *   pagamento do novo ciclo não foi confirmado → não libera.
 * - `trialing` libera apenas dentro do prazo de teste. Teste vencido não conta
 *   como pagamento.
 * - `past_due` (pagamento pendente), `canceled` e `expired` nunca liberam.
 *
 * Contratar não é pagar: o status só vira `active` quando o webhook do provedor
 * confirma a transação. Enquanto isso o usuário continua sem acesso.
 */
export function assinaturaLiberaAcesso(
  assinatura: AssinaturaParaClassificar | null | undefined,
  agora: Date = new Date()
): boolean {
  if (!assinatura) return false;

  const dentroDoPeriodo = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const limite = new Date(iso);
    if (Number.isNaN(limite.getTime())) return false;
    return agora <= limite;
  };

  if (assinatura.status === "active") {
    return dentroDoPeriodo(assinatura.currentPeriodEnd);
  }
  if (assinatura.status === "trialing") {
    return dentroDoPeriodo(assinatura.trialEndsAt ?? assinatura.currentPeriodEnd);
  }
  return false;
}

/**
 * Classifica a conta para fins de acesso e para os filtros do painel.
 *
 * Conta institucional é sempre `estudante`, mesmo que também assine — é a
 * condição de acesso que manda, e ela já está liberada.
 */
export function classificarConta(
  email: string | null | undefined,
  assinatura: AssinaturaParaClassificar | null | undefined,
  agora: Date = new Date()
): CategoriaConta {
  if (ehEmailInstitucional(email)) return "estudante";
  return assinaturaLiberaAcesso(assinatura, agora) ? "pagante" : "sem_assinatura";
}

/**
 * Conta administrativa não passa por exigência de plano.
 *
 * O usuário já tem autorização administrativa pela estrutura existente
 * (cargo/isAdmin). Esta função NÃO concede privilégio nenhum: ela apenas
 * impede que o portão de assinatura derrube quem já é administrador. A
 * verificação de que a pessoa é admin continua sendo a de antes.
 */
export function dispensaPlanoPorSerAdministrativo(usuario: {
  isAdmin?: boolean;
  role?: string | null;
} | null | undefined): boolean {
  if (!usuario) return false;
  if (usuario.isAdmin === true) return true;
  const papel = (usuario.role || "").trim().toLowerCase();
  return papel === "adm chefe" || papel === "funcionário adm" || papel === "funcionario adm";
}

/** Rótulos usados na interface (não alteram cargo nenhum, são só exibição). */
export const ROTULOS_CATEGORIA: Record<CategoriaConta, string> = {
  estudante: "Estudante",
  pagante: "Pagante",
  sem_assinatura: "Conta pessoal sem assinatura",
};
