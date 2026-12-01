/**
 * Contratação da assinatura individual — ponte com a Edge Function
 * `billing-api`.
 *
 * REGRA QUE NÃO PODE SER QUEBRADA
 * -------------------------------
 * Escolher a instituição de pagamento NÃO contrata e NÃO libera nada. Essa
 * função apenas registra a intenção ("quero o plano mensal, pagando pelo
 * Inter") no servidor, que é quem decide preço, status e liberação.
 *
 * Confirmar pagamento continua sendo exclusivamente o webhook do provedor.
 * Nem esta função, nem a tela, escrevem `status = 'active'`.
 *
 * Sem `MERCADOPAGO_ACCESS_TOKEN` configurado, o servidor responde que a
 * cobrança foi registrada mas não há link de pagamento — a tela mostra isso
 * com todas as letras, em vez de fingir que contratou.
 */
import { getEffectiveSupabaseAnonKey, getSupabaseClient, isSupabaseConfigured } from "./supabase.ts";
import type { CicloCobranca, IdPlanoIndividual } from "./individualPlans.ts";

export interface ResultadoContratacao {
  ok: boolean;
  status: number;
  /** Status REAL da assinatura devolvido pelo servidor. */
  statusAssinatura: "trialing" | "active" | "past_due" | "canceled" | "expired" | null;
  /** `true` só quando o servidor confirma que o pagamento foi reconhecido. */
  liberado: boolean;
  /** Link de pagamento do provedor, quando existir de verdade. */
  urlPagamento: string | null;
  mensagem: string;
  erro: string | null;
  precisaLogin: boolean;
}

function urlDaFuncao(): string {
  const url = (getSupabaseClient() as any)?.supabaseUrl as string | undefined;
  return `${(url || "").replace(/\/$/, "")}/functions/v1/billing-api`;
}

async function tokenDeAcesso(): Promise<string | null> {
  try {
    const { data } = await getSupabaseClient().auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Envia a contratação para o servidor.
 *
 * O cliente manda apenas: plano escolhido e ciclo. NUNCA preço. Se a tela
 * pudesse mandar o valor, bastaria alterar o `body` para pagar R$ 0,01.
 */
export async function contratarPlanoIndividual(entrada: {
  plano: Exclude<IdPlanoIndividual, "gratuito">;
  ciclo: CicloCobranca;
  /** Instituição escolhida — registrada para auditoria e para o financeiro. */
  meioPagamento: string;
  /** Plano de referência em `plans.id` (o vínculo de FK do banco). */
  planIdReferencia: string;
}): Promise<ResultadoContratacao> {
  const vazio: ResultadoContratacao = {
    ok: false,
    status: 0,
    statusAssinatura: null,
    liberado: false,
    urlPagamento: null,
    mensagem: "",
    erro: null,
    precisaLogin: false,
  };

  if (!isSupabaseConfigured()) {
    return { ...vazio, erro: "Banco de dados não configurado neste ambiente." };
  }

  const token = await tokenDeAcesso();
  if (!token) {
    return {
      ...vazio,
      status: 401,
      precisaLogin: true,
      erro:
        "Para contratar, entre com sua conta Google. A assinatura precisa estar ligada a um usuário verificado.",
    };
  }

  try {
    const resposta = await fetch(`${urlDaFuncao()}/me/subscription/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: getEffectiveSupabaseAnonKey(),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        plan_id: entrada.planIdReferencia,
        plano_individual: entrada.plano,
        billing_cycle: entrada.ciclo,
        meio_pagamento: entrada.meioPagamento,
      }),
    });

    const corpo = await resposta.json().catch(() => null);

    if (!resposta.ok) {
      return {
        ...vazio,
        status: resposta.status,
        erro: corpo?.error || `Não foi possível registrar a contratação (HTTP ${resposta.status}).`,
        precisaLogin: corpo?.precisaLoginSupabase === true,
      };
    }

    const assinatura = corpo?.assinatura ?? null;
    const statusAssinatura = (assinatura?.status ?? null) as ResultadoContratacao["statusAssinatura"];

    /*
      `liberado` só é verdadeiro com status `active` — isto é, quando o
      pagamento já foi confirmado pelo webhook. `trialing` NÃO libera nada:
      o teste existe para a instituição, não para burlar a cobrança
      individual.
    */
    const liberado = statusAssinatura === "active";

    return {
      ok: true,
      status: resposta.status,
      statusAssinatura,
      liberado,
      urlPagamento: corpo?.pagamento?.url ?? null,
      mensagem:
        corpo?.pagamento?.mensagem ||
        corpo?.mensagem ||
        (liberado
          ? "Pagamento confirmado. Seu plano está liberado."
          : "Contratação registrada. O acesso é liberado quando o pagamento for confirmado."),
      erro: null,
      precisaLogin: false,
    };
  } catch (err: any) {
    return {
      ...vazio,
      erro:
        err?.message === "Failed to fetch"
          ? "Não foi possível falar com o servidor de pagamento. Verifique a conexão e tente novamente."
          : err?.message || "Falha ao registrar a contratação.",
    };
  }
}
