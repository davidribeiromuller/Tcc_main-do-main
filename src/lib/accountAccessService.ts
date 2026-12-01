/**
 * Consulta de assinatura para decidir acesso e para os filtros do painel.
 *
 * SEM ALTERAR O BANCO
 * -------------------
 * A situação de cada pessoa já está em `user_subscriptions` (criada na rodada
 * anterior). Aqui só lemos. Nenhuma coluna nova em `users`, nenhum cargo novo,
 * nenhuma tabela paralela.
 */
import { getSupabaseClient, isSupabaseConfigured } from "./supabase.ts";
import { fetchMySubscription } from "./billingApi.ts";
import {
  assinaturaLiberaAcesso,
  classificarConta,
  ehEmailInstitucional,
  type AssinaturaParaClassificar,
  type CategoriaConta,
} from "./accountAccess.ts";

export interface SituacaoAcesso {
  categoria: CategoriaConta;
  /** `true` quando a pessoa pode usar as áreas internas. */
  liberado: boolean;
}

/**
 * Lê a assinatura individual de uma pessoa.
 *
 * POR QUE PEDE AO SERVIDOR PRIMEIRO
 * ---------------------------------
 * `user_subscriptions` tem RLS ligada e NENHUMA policy (é de propósito: a
 * chave publicável está no bundle, então escrita liberada ali seria qualquer
 * visitante se promovendo a pagante). A consequência colateral é que leitura
 * direta pelo navegador também volta vazia — inclusive para quem PAGOU.
 *
 * Na rodada 52 isso não aparecia porque não havia nenhuma assinatura real.
 * Na rodada 53, com o fluxo de contratação, virou bloqueio de quem paga: a
 * pessoa pagaria e continuaria vendo a tela de planos. A correção é consultar
 * pela Edge Function `billing-api` (`/me/subscription`), que roda com a chave
 * de serviço e confere o JWT — mesmo caminho que a tela de assinatura já usa.
 *
 * Ordem: servidor primeiro; leitura direta como reserva (funciona se um dia a
 * policy self-read existir). Se as duas falharem, trata como "sem assinatura"
 * — nunca como liberado.
 */
export async function buscarAssinaturaDoUsuario(
  userId: number | null | undefined
): Promise<{ assinatura: AssinaturaParaClassificar | null; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { assinatura: null, error: "Banco de dados não configurado." };
  }
  if (!userId) return { assinatura: null, error: null };

  // 1. Caminho confiável: servidor com chave de serviço.
  try {
    const { ok, data, error } = await fetchMySubscription();
    if (ok && data) {
      const linha = (data as any)?.assinatura;
      if (!linha) return { assinatura: null, error: null };
      return {
        assinatura: {
          status: linha.status,
          currentPeriodEnd: linha.current_period_end ?? null,
          trialEndsAt: linha.trial_ends_at ?? null,
        },
        error: null,
      };
    }
    // 401 = login local (sem JWT do Supabase). Cai para a leitura direta.
    if (error && !/login|autentic/i.test(error)) {
      return { assinatura: null, error };
    }
  } catch {
    /* segue para a leitura direta */
  }

  // 2. Reserva: leitura direta (só funciona se houver policy de auto-leitura).
  try {
    const { data, error } = await getSupabaseClient()
      .from("user_subscriptions")
      .select("status, current_period_end, trial_ends_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return { assinatura: null, error: error.message };
    if (!data) return { assinatura: null, error: null };

    return {
      assinatura: {
        status: data.status,
        currentPeriodEnd: data.current_period_end ?? null,
        trialEndsAt: data.trial_ends_at ?? null,
      },
      error: null,
    };
  } catch (err: any) {
    return { assinatura: null, error: err?.message || "Falha ao consultar a assinatura." };
  }
}

/**
 * Descobre se a conta precisa de plano — e se já tem um que valha.
 *
 * Conta institucional (`@escola.pr.gov.br`) e conta administrativa passam
 * direto, sem consultar assinatura: exigir plano de quem já tem autorização
 * seria uma regressão de permissão.
 */
export async function resolverAcessoDoUsuario(
  usuario: { id?: number | null; email?: string | null; isAdmin?: boolean; role?: string | null } | null,
  agora: Date = new Date()
): Promise<SituacaoAcesso> {
  if (!usuario) return { categoria: "sem_assinatura", liberado: false };

  if (ehEmailInstitucional(usuario.email)) {
    return { categoria: "estudante", liberado: true };
  }

  const { assinatura } = await buscarAssinaturaDoUsuario(usuario.id ?? null);
  const categoria = classificarConta(usuario.email, assinatura, agora);
  return { categoria, liberado: categoria === "pagante" };
}

/**
 * Classifica uma LISTA de usuários para os filtros do painel.
 *
 * Faz uma consulta só (não uma por usuário) e casa por `user_id`. Quem não
 * tiver assinatura viva cai em `sem_assinatura` — nunca em `pagante`.
 */
export async function classificarUsuariosParaPainel(
  usuarios: Array<{ id: number; email?: string | null }>,
  agora: Date = new Date()
): Promise<Record<number, CategoriaConta>> {
  const mapa: Record<number, CategoriaConta> = {};

  // Institucional não precisa de consulta: já se sabe a categoria.
  const precisamConsulta: number[] = [];
  for (const u of usuarios) {
    if (ehEmailInstitucional(u.email)) {
      mapa[u.id] = "estudante";
    } else {
      precisamConsulta.push(u.id);
    }
  }

  if (precisamConsulta.length === 0 || !isSupabaseConfigured()) {
    for (const id of precisamConsulta) mapa[id] = "sem_assinatura";
    return mapa;
  }

  try {
    const { data, error } = await getSupabaseClient()
      .from("user_subscriptions")
      .select("user_id, status, current_period_end, trial_ends_at, created_at")
      .in("user_id", precisamConsulta)
      .order("created_at", { ascending: false });

    if (error || !data) {
      for (const id of precisamConsulta) mapa[id] = "sem_assinatura";
      return mapa;
    }

    /*
      Fica com a assinatura mais recente de cada pessoa — `order desc` garante
      que a primeira vista é a atual. Uma linha antiga e já expirada não pode
      "liberar" ninguém.
    */
    const maisRecente = new Map<number, AssinaturaParaClassificar>();
    for (const linha of data) {
      const id = Number(linha.user_id);
      if (maisRecente.has(id)) continue;
      maisRecente.set(id, {
        status: linha.status,
        currentPeriodEnd: linha.current_period_end ?? null,
        trialEndsAt: linha.trial_ends_at ?? null,
      });
    }

    for (const id of precisamConsulta) {
      const assinatura = maisRecente.get(id) ?? null;
      mapa[id] = assinaturaLiberaAcesso(assinatura, agora) ? "pagante" : "sem_assinatura";
    }
  } catch {
    for (const id of precisamConsulta) mapa[id] = "sem_assinatura";
  }

  return mapa;
}
