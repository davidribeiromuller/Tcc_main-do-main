/**
 * Assinatura individual — pessoa física que usa o app com e-mail pessoal.
 *
 * POR QUE EXISTE
 * --------------
 * Antes só era possível criar conta com e-mail institucional (@escola). Quem
 * não pertence a uma escola ficava de fora. A regra nova: e-mail pessoal
 * também cria conta, mas o acesso completo depende de uma assinatura — e quem
 * paga é a própria pessoa, não a instituição.
 *
 * POR QUE NÃO USA `subscriptions`
 * -------------------------------
 * Aquela tabela tem `school_id NOT NULL`: toda assinatura ali é de uma escola.
 * Uma pessoa física não tem escola, e inventar uma linha com escola fictícia
 * contaminaria o painel financeiro (receita de escola que não existe).
 *
 * A escrita é feita pela Edge Function `billing-api` (rota /me/subscription),
 * com a chave de serviço. O cliente só lê a própria linha: `user_subscriptions`
 * tem RLS ligada e nenhuma permissão para anon/authenticated.
 */
import { getSupabaseClient, isSupabaseConfigured } from "./supabase.ts";

export type StatusAssinaturaIndividual =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "expired";

export interface AssinaturaIndividual {
  id: string;
  userId: number;
  planId: string;
  planName: string | null;
  status: StatusAssinaturaIndividual;
  billingCycle: "monthly" | "annual";
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  provider: string;
}

/**
 * Acesso efetivo — a mesma ideia de `resolveAccessState`, mas para pessoa
 * física. Quem não tem assinatura continua lendo o app (mural, eventos,
 * escolas); publicar e criar evento exige assinatura vigente.
 */
export interface AcessoIndividual {
  /** Pode ver o conteúdo. Praticamente sempre true: leitura é aberta. */
  podeLer: boolean;
  /** Pode publicar comunicado, criar evento e confirmar presença. */
  podeEscrever: boolean;
  /** Explicação pronta para a tela, quando o acesso está limitado. */
  motivo: string | null;
  diasDeTesteRestantes: number | null;
  statusEfetivo: StatusAssinaturaIndividual | "sem_assinatura";
}

function diasEntre(agora: Date, alvo: Date): number {
  return Math.ceil((alvo.getTime() - agora.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Traduz status + datas em "pode ou não pode".
 *
 * `past_due` mantém leitura e bloqueia escrita: a pessoa não perde o histórico
 * por um pagamento atrasado, mas o serviço pago fica suspenso até regularizar.
 */
export function resolverAcessoIndividual(
  assinatura: AssinaturaIndividual | null,
  agora: Date = new Date()
): AcessoIndividual {
  if (!assinatura) {
    return {
      podeLer: true,
      podeEscrever: false,
      motivo:
        "Sua conta é de aplicativo e ainda não tem assinatura. Você pode ver o mural e os eventos; para publicar, escolha um plano.",
      diasDeTesteRestantes: null,
      statusEfetivo: "sem_assinatura",
    };
  }

  const fimTeste = assinatura.trialEndsAt ? new Date(assinatura.trialEndsAt) : null;
  const fimPeriodo = assinatura.currentPeriodEnd
    ? new Date(assinatura.currentPeriodEnd)
    : null;

  if (assinatura.status === "trialing") {
    const valido = !fimTeste || agora <= fimTeste;
    if (!valido) {
      return {
        podeLer: true,
        podeEscrever: false,
        motivo: "Seu período de teste terminou. Escolha um plano para voltar a publicar.",
        diasDeTesteRestantes: 0,
        statusEfetivo: "expired",
      };
    }
    const restantes = fimTeste ? Math.max(0, diasEntre(agora, fimTeste)) : null;
    return {
      podeLer: true,
      podeEscrever: true,
      motivo:
        restantes !== null && restantes <= 7
          ? `Seu teste termina em ${restantes} dia(s).`
          : null,
      diasDeTesteRestantes: restantes,
      statusEfetivo: "trialing",
    };
  }

  if (assinatura.status === "active") {
    // Fim de período vencido sem novo pagamento: cai para pendente.
    if (fimPeriodo && agora > fimPeriodo) {
      return {
        podeLer: true,
        podeEscrever: false,
        motivo:
          "O período pago terminou e não identificamos o pagamento. Regularize para voltar a publicar.",
        diasDeTesteRestantes: null,
        statusEfetivo: "past_due",
      };
    }
    return {
      podeLer: true,
      podeEscrever: true,
      motivo: null,
      diasDeTesteRestantes: null,
      statusEfetivo: "active",
    };
  }

  if (assinatura.status === "past_due") {
    return {
      podeLer: true,
      podeEscrever: false,
      motivo: "Pagamento pendente. Regularize para voltar a publicar.",
      diasDeTesteRestantes: null,
      statusEfetivo: "past_due",
    };
  }

  return {
    podeLer: true,
    podeEscrever: false,
    motivo:
      assinatura.status === "canceled"
        ? "Assinatura cancelada. Seus dados continuam aqui — reative quando quiser."
        : "Assinatura expirada. Seus dados continuam aqui — escolha um plano para voltar a publicar.",
    diasDeTesteRestantes: null,
    statusEfetivo: assinatura.status,
  };
}

function mapear(linha: any): AssinaturaIndividual {
  return {
    id: String(linha.id),
    userId: Number(linha.user_id),
    planId: String(linha.plan_id),
    planName: linha.plan_name ?? null,
    status: (linha.status ?? "trialing") as StatusAssinaturaIndividual,
    billingCycle: linha.billing_cycle === "annual" ? "annual" : "monthly",
    trialEndsAt: linha.trial_ends_at ?? null,
    currentPeriodEnd: linha.current_period_end ?? null,
    cancelAtPeriodEnd: linha.cancel_at_period_end === true,
    provider: linha.provider ?? "sandbox",
  };
}

/** Lê a assinatura da própria pessoa. Nunca lança: devolve erro descritivo. */
export async function buscarMinhaAssinatura(
  userId: number | undefined
): Promise<{ assinatura: AssinaturaIndividual | null; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { assinatura: null, error: "Banco de dados não configurado neste ambiente." };
  }
  if (!userId) return { assinatura: null, error: null };

  try {
    const { data, error } = await getSupabaseClient()
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    /*
      Sem permissão de leitura direta (RLS fechada), isso devolve erro — e não
      é falha do app: a assinatura individual é consultada pelo servidor. Quem
      chama deve tratar `error` como "não sei ainda", não como "não tem".
    */
    if (error) return { assinatura: null, error: error.message };
    return { assinatura: data ? mapear(data) : null, error: null };
  } catch (err: any) {
    return { assinatura: null, error: err?.message || "Falha ao consultar a assinatura." };
  }
}
