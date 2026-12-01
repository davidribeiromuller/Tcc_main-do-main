/**
 * Página de planos — a vitrine comercial do eloEscola.
 *
 * DUAS OFERTAS, UM LUGAR
 * ----------------------
 * 1. **Pessoa física** (`OFERTAS_INDIVIDUAIS`, em `lib/individualPlans.ts`):
 *    IA grátis, mensal R$ 9,90, anual R$ 99,90. Não depende do banco, então
 *    aparece sempre — inclusive com a conta pessoal sem assinatura, que é
 *    quem mais precisa ver esta tela.
 * 2. **Instituição** (`public.plans`, via `fetchPlansCatalog()`): o catálogo
 *    que já existia, com implantação, limites e adicionais.
 *
 * POR QUE ISSO IMPORTA (rodada 53)
 * --------------------------------
 * Antes, a tela inteira dependia de `fetchPlansCatalog()`. Se aquela consulta
 * falhasse — rede, RLS, projeto Supabase trocado —, a página mostrava SÓ o
 * aviso de indisponibilidade, sem nenhum plano e sem nenhum caminho de saída.
 * Era o "fundo com uma notificação" relatado. Agora a oferta individual é
 * renderizada a partir de constantes locais e a falha do catálogo
 * institucional vira um aviso *dentro* de uma página completa, não a página.
 *
 * NENHUM PREÇO INVENTADO
 * ----------------------
 * Preço de instituição continua vindo do banco (regra da rodada 45: não
 * inventar valor para "ficar bonito"). Preço individual vem de uma única
 * constante, para não ficar espalhado em componente.
 *
 * A IA É GRATUITA PARA TODOS
 * --------------------------
 * O botão "Acessar IA gratuitamente" chama `onAbrirIA`, que abre o
 * `AIChatAssistant` já existente. Nenhuma verificação de assinatura é feita
 * nesse caminho — nem aqui, nem na guarda de rotas, nem no servidor.
 */
import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  Check,
  Sparkles,
  Users,
  Building2,
  Loader2,
  AlertCircle,
  Crown,
  CalendarCheck,
  BadgePercent,
  Puzzle,
  GraduationCap,
  Code2,
  Palette,
  Bot,
  BarChart3,
  ShieldCheck,
  ChevronRight,
  CreditCard,
  X,
  PartyPopper,
  Lock,
} from "lucide-react";
import { fetchPlansCatalog, type PlansCatalog, type PlanView } from "../lib/plansService.ts";
import { formatBRL, annualSavingsCents, monthlyEquivalent, FEATURE_LABELS } from "../lib/subscription.ts";
import { submitDemoLead } from "../lib/billingApi.ts";
import {
  OFERTAS_INDIVIDUAIS,
  MEIOS_DE_PAGAMENTO,
  PLANO_REFERENCIA_ID,
  formatarReais,
  ofertaPorId,
  type IdPlanoIndividual,
  type MeioPagamento,
} from "../lib/individualPlans.ts";
import { contratarPlanoIndividual } from "../lib/individualCheckout.ts";

interface PlansAndPricingProps {
  onNavigate: (screen: string) => void;
  /** Abre o Assistente Elo (IA). É o mesmo componente de sempre. */
  onAbrirIA?: () => void;
}

/** Ícone por adicional, para o card não ser só texto. */
const ICONE_ADDON: Record<string, typeof Bot> = {
  ai_advanced: Bot,
  reports: BarChart3,
  personalization: Palette,
  training: GraduationCap,
  integration: Code2,
};

/** Recursos que todo plano entrega (base do produto). */
const RECURSOS_BASE = [
  "Feed de comunicados",
  "Mural de eventos",
  "Calendário",
  "Compromissos",
  "Mapas",
  "Pesquisa de eventos",
  "Perfil institucional",
  "Gestão da assinatura",
];

const ICONE_OFERTA: Record<IdPlanoIndividual, typeof Bot> = {
  gratuito: Sparkles,
  mensal: CalendarCheck,
  anual: Crown,
};

export default function PlansAndPricing({ onNavigate, onAbrirIA }: PlansAndPricingProps) {
  const [catalogo, setCatalogo] = useState<PlansCatalog | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ciclo, setCiclo] = useState<"monthly" | "annual">("monthly");

  /**
   * Contratação individual.
   *
   * `ofertaEmContratacao` aberto = etapa de pagamento visível. O fluxo é:
   * clicar no botão do plano → escolher instituição → continuar.
   */
  const [ofertaEmContratacao, setOfertaEmContratacao] = useState<IdPlanoIndividual | null>(null);
  const [meioEscolhido, setMeioEscolhido] = useState<MeioPagamento["id"] | null>(null);
  const [enviandoContratacao, setEnviandoContratacao] = useState(false);
  const [resultadoContratacao, setResultadoContratacao] = useState<
    { tipo: "ok" | "erro"; mensagem: string; url: string | null } | null
  >(null);

  // Formulário de demonstração
  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", school_name: "", plan_interest: "" });
  const [enviando, setEnviando] = useState(false);
  const [formOk, setFormOk] = useState<string | null>(null);
  const [formErro, setFormErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const { catalog, error } = await fetchPlansCatalog();
      if (cancelado) return;
      setCatalogo(catalog);
      setErro(error);
      setCarregando(false);
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  const descontoAnual = catalogo?.annualDiscountPercent ?? 10;

  /** Valor exibido no card institucional, conforme o ciclo escolhido. */
  const valorDoCiclo = useMemo(
    () => (plano: PlanView) =>
      ciclo === "annual" ? plano.annual_price_cents : plano.monthly_price_cents,
    [ciclo]
  );

  const enviarLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErro(null);
    setFormOk(null);
    setEnviando(true);
    const { ok, error } = await submitDemoLead({ ...form });
    setEnviando(false);
    if (!ok) {
      setFormErro(error || "Não foi possível enviar seu contato agora.");
      return;
    }
    setFormOk("Recebemos seu contato. A equipe do eloEscola vai chamar você para agendar a demonstração.");
    setForm({ name: "", email: "", phone: "", school_name: "", plan_interest: "" });
  };

  /** Abre a etapa de pagamento para um plano individual. */
  const abrirPagamento = (id: IdPlanoIndividual) => {
    setResultadoContratacao(null);
    setMeioEscolhido(null);
    setOfertaEmContratacao(id);
    // Leva a pessoa até a etapa, no celular a tela é longa.
    requestAnimationFrame(() => {
      document.getElementById("etapa-pagamento")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  /**
   * Registra a contratação no servidor.
   *
   * O servidor decide o preço e o status. Aqui não se grava nada, não se
   * libera nada: `contratarPlanoIndividual` só devolve o que o servidor disse.
   */
  const continuarParaPagamento = async () => {
    if (!ofertaEmContratacao || !meioEscolhido) return;
    const oferta = ofertaPorId(ofertaEmContratacao);
    if (!oferta.ciclo) return;

    setEnviandoContratacao(true);
    setResultadoContratacao(null);

    const resultado = await contratarPlanoIndividual({
      plano: oferta.id === "anual" ? "anual" : "mensal",
      ciclo: oferta.ciclo,
      meioPagamento: meioEscolhido,
      planIdReferencia: PLANO_REFERENCIA_ID,
    });

    setEnviandoContratacao(false);

    if (!resultado.ok) {
      setResultadoContratacao({
        tipo: "erro",
        mensagem: resultado.erro || "Não foi possível registrar a contratação.",
        url: null,
      });
      return;
    }

    setResultadoContratacao({
      tipo: "ok",
      mensagem: `${oferta.nome} · ${oferta.precoLabel} · ${MEIOS_DE_PAGAMENTO.find((m) => m.id === meioEscolhido)?.nome}. ${resultado.mensagem}`,
      url: resultado.urlPagamento,
    });
  };

  return (
    <div className="flex flex-col w-full pb-24 text-brand-text-light dark:text-brand-text-dark">
      {/* Cabeçalho — igual ao das outras telas internas */}
      <div className="border-b border-brand-primary/10">
        <div className="max-w-6xl mx-auto w-full flex items-center gap-3 px-5 sm:px-6 py-4">
          <button
            onClick={() => onNavigate("welcome")}
            aria-label="Voltar"
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-lg font-bold">Planos do eloEscola</h1>
        </div>
      </div>

      <div className="max-w-6xl mx-auto w-full px-5 sm:px-6 py-8">
        {/*
          Volta ao dashboard.
          -------------------
          Esta tela é acessada por URL (`/planos`), por redirecionamento da
          guarda de rotas e pelo toast — três caminhos em que a barra de
          navegação de baixo do celular não aparece (ela só existe nas abas
          principais). Sem este botão, a única saída era o "voltar" do
          navegador. Fica no topo, alinhado à esquerda, no mesmo lugar em que
          as outras telas internas colocam a seta.
        */}
        <button
          type="button"
          onClick={() => onNavigate("feed")}
          className="mb-5 inline-flex items-center gap-1.5 px-3 py-2 -ml-1 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          aria-label="Voltar ao dashboard"
        >
          <ArrowLeft size={16} />
          <span>Voltar ao dashboard</span>
        </button>

        {/* Apresentação */}
        <div className="text-center max-w-2xl mx-auto mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-primary/10 text-brand-primary text-xs font-semibold mb-4">
            <Sparkles size={13} />
            Escolha como usar o eloEscola
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold leading-tight">
            A inteligência artificial é gratuita para todo mundo
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Você pode conversar com o Assistente Elo agora, sem pagar nada e sem contratar plano.
            A assinatura existe para as demais funcionalidades do app.
          </p>
        </div>

        {/* ------------------------------------------------------------------
            Destaque da IA gratuita — o caminho que não exige pagamento.
            Fica acima dos planos de propósito: é a resposta para quem chegou
            aqui bloqueado e só quer usar a IA.
        ------------------------------------------------------------------ */}
        <div className="mb-10 rounded-2xl border border-emerald-300/70 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-start gap-3 flex-1">
              <div className="shrink-0 w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                <Bot size={20} />
              </div>
              <div>
                <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <ShieldCheck size={15} /> Assistente Elo — sempre grátis
                </p>
                <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 mt-1">
                  Não precisa de plano, cartão nem assinatura. Vale para conta pessoal, institucional
                  e administradores.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                if (onAbrirIA) onAbrirIA();
                else onNavigate("feed");
              }}
              className="shrink-0 w-full sm:w-auto px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer flex items-center justify-center gap-2"
            >
              <Sparkles size={15} /> ACESSAR IA GRATUITAMENTE
            </button>
          </div>
        </div>

        {/* ------------------------------------------------------------------
            PLANOS INDIVIDUAIS (pessoa física)
            Vêm de constantes locais: aparecem mesmo se o banco falhar.
        ------------------------------------------------------------------ */}
        <div className="mb-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Users size={17} className="text-brand-primary" />
            Para você, com e-mail pessoal
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Assinatura individual. A IA continua gratuita em qualquer uma das opções.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          {OFERTAS_INDIVIDUAIS.map((oferta, indice) => {
            const Icone = ICONE_OFERTA[oferta.id];
            const destaque = oferta.id === "anual";
            const gratuito = oferta.id === "gratuito";
            return (
              <motion.div
                key={oferta.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: indice * 0.06 }}
                className={`relative flex flex-col rounded-2xl border p-6 ${
                  gratuito
                    ? "border-emerald-300 dark:border-emerald-800 bg-white/70 dark:bg-white/5"
                    : destaque
                      ? "border-brand-primary bg-brand-primary/5 dark:bg-brand-primary/10"
                      : "border-brand-primary/15 bg-white/70 dark:bg-white/5"
                }`}
              >
                {destaque && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-primary text-white text-[11px] font-bold px-3 py-1 rounded-full">
                    Melhor preço
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <Icone size={17} className={gratuito ? "text-emerald-600" : "text-brand-primary"} />
                  <h4 className="text-lg font-bold">{oferta.nome}</h4>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{oferta.resumo}</p>

                <div className="mt-4">
                  <span className="text-3xl font-bold">{oferta.precoLabel.split("/")[0]}</span>
                  {oferta.precoLabel.includes("/") && (
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      /{oferta.precoLabel.split("/")[1]}
                    </span>
                  )}
                  {gratuito && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                      Sempre. Sem cartão, sem plano.
                    </p>
                  )}
                  {destaque && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                      Economia de {formatarReais(990 * 12 - 9990)} em relação a 12 meses do plano mensal
                    </p>
                  )}
                </div>

                <ul className="mt-5 space-y-2 text-sm flex-1">
                  {oferta.beneficios.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <Check
                        size={14}
                        className={`shrink-0 mt-0.5 ${gratuito ? "text-emerald-600" : "text-brand-primary"}`}
                      />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => {
                    if (gratuito) {
                      if (onAbrirIA) onAbrirIA();
                      else onNavigate("feed");
                      return;
                    }
                    abrirPagamento(oferta.id);
                  }}
                  className={`mt-6 w-full py-3 rounded-xl font-bold text-xs sm:text-sm cursor-pointer transition ${
                    gratuito
                      ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                      : destaque
                        ? "bg-brand-primary text-white hover:opacity-90"
                        : "border border-brand-primary text-brand-primary hover:bg-brand-primary/10"
                  }`}
                >
                  {oferta.acao}
                </button>
              </motion.div>
            );
          })}
        </div>

        {/* ------------------------------------------------------------------
            ETAPA DE PAGAMENTO
            Aparece ao clicar em "Assinar plano mensal/anual".
        ------------------------------------------------------------------ */}
        <AnimatePresence>
          {ofertaEmContratacao && ofertaEmContratacao !== "gratuito" && (
            <motion.div
              id="etapa-pagamento"
              key="etapa-pagamento"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-10 rounded-2xl border border-brand-primary/25 bg-white/80 dark:bg-white/5 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3 mb-5">
                  <div>
                    <h3 className="text-lg font-bold flex items-center gap-2">
                      <CreditCard size={18} className="text-brand-primary" />
                      ESCOLHA SUA FORMA DE PAGAMENTO
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Selecione sua instituição ou meio de pagamento para continuar com a
                      contratação do seu plano.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setOfertaEmContratacao(null);
                      setMeioEscolhido(null);
                      setResultadoContratacao(null);
                    }}
                    aria-label="Fechar etapa de pagamento"
                    className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Resumo do que está sendo contratado: plano + preço, juntos */}
                <div className="mb-5 rounded-xl bg-brand-primary/5 dark:bg-brand-primary/10 border border-brand-primary/20 p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide font-bold text-brand-primary">
                      Plano selecionado
                    </p>
                    <p className="font-bold text-sm">
                      eloEscola {ofertaPorId(ofertaEmContratacao).nome}
                    </p>
                  </div>
                  <p className="text-xl font-bold">{ofertaPorId(ofertaEmContratacao).precoLabel}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {MEIOS_DE_PAGAMENTO.map((meio) => {
                    const selecionado = meioEscolhido === meio.id;
                    return (
                      <button
                        key={meio.id}
                        type="button"
                        onClick={() => {
                          setMeioEscolhido(meio.id);
                          setResultadoContratacao(null);
                        }}
                        aria-pressed={selecionado}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left cursor-pointer transition ${
                          selecionado
                            ? "border-brand-primary bg-brand-primary/10 ring-2 ring-brand-primary/30"
                            : "border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                        }`}
                      >
                        <span
                          className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center font-bold text-[11px]"
                          style={{ backgroundColor: meio.cor, color: meio.corTexto }}
                          aria-hidden="true"
                        >
                          {meio.sigla}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold truncate">{meio.nome}</span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {meio.descricao}
                          </span>
                        </span>
                        {selecionado && <Check size={16} className="text-brand-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={continuarParaPagamento}
                  disabled={!meioEscolhido || enviandoContratacao}
                  className="mt-5 w-full sm:w-auto px-6 py-3 rounded-xl bg-brand-primary text-white font-bold text-sm cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {enviandoContratacao ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Registrando…
                    </>
                  ) : (
                    <>
                      CONTINUAR PARA PAGAMENTO <ChevronRight size={15} />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-3 flex items-start gap-1.5">
                  <Lock size={12} className="shrink-0 mt-0.5" />
                  Escolher a instituição não conclui o pagamento. O acesso ao plano é liberado
                  somente depois que o pagamento for confirmado pelo meio escolhido.
                </p>

                {resultadoContratacao && (
                  <div
                    className={`mt-4 rounded-xl border p-4 text-xs sm:text-sm flex gap-2 ${
                      resultadoContratacao.tipo === "ok"
                        ? "border-emerald-300/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                        : "border-red-300/70 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200"
                    }`}
                  >
                    {resultadoContratacao.tipo === "ok" ? (
                      <PartyPopper size={16} className="shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p>{resultadoContratacao.mensagem}</p>
                      {resultadoContratacao.url && (
                        <a
                          href={resultadoContratacao.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block font-bold underline"
                        >
                          Abrir o pagamento
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ------------------------------------------------------------------
            CATÁLOGO INSTITUCIONAL (o que já existia)
            Falha aqui NÃO derruba a página: vira aviso dentro dela.
        ------------------------------------------------------------------ */}
        <div className="mt-14">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Building2 size={17} className="text-brand-primary" />
            Para instituições de ensino
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
            Quem contrata é a escola. Alunos, professores e responsáveis usam as funcionalidades
            essenciais gratuitamente.
          </p>

          {/* Alternância de ciclo */}
          {!carregando && catalogo && (
            <div className="flex items-center justify-start mb-6">
              <div className="inline-flex rounded-xl border border-brand-primary/15 p-1 bg-white/60 dark:bg-white/5">
                <button
                  onClick={() => setCiclo("monthly")}
                  className={`px-4 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                    ciclo === "monthly" ? "bg-brand-primary text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Mensal
                </button>
                <button
                  onClick={() => setCiclo("annual")}
                  className={`px-4 py-2 text-sm font-semibold rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                    ciclo === "annual" ? "bg-brand-primary text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Anual
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      ciclo === "annual"
                        ? "bg-white/20"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    }`}
                  >
                    −{descontoAnual}%
                  </span>
                </button>
              </div>
            </div>
          )}

          {carregando && (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-500">
              <Loader2 className="animate-spin" size={22} />
              <p className="text-sm">Carregando planos institucionais…</p>
            </div>
          )}

          {!carregando && erro && (
            <div className="rounded-2xl border border-amber-300/60 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-5 flex gap-3">
              <AlertCircle className="text-amber-600 shrink-0" size={20} />
              <div>
                <p className="font-semibold text-sm text-amber-900 dark:text-amber-200">
                  Os planos institucionais não carregaram agora
                </p>
                <p className="text-xs mt-1 text-amber-800 dark:text-amber-300">{erro}</p>
                <p className="text-xs mt-2 text-amber-700 dark:text-amber-400">
                  Os planos individuais acima continuam válidos e o Assistente Elo segue gratuito.
                  Se você representa uma escola, fale com a equipe pelo formulário abaixo.
                </p>
              </div>
            </div>
          )}

          {/* Cards institucionais */}
          {!carregando && catalogo && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {catalogo.plans.map((plano, indice) => {
                const destaque = indice === 1;
                const valor = valorDoCiclo(plano);
                const economia =
                  ciclo === "annual"
                    ? annualSavingsCents(plano.monthly_price_cents, plano.annual_price_cents)
                    : 0;

                return (
                  <motion.div
                    key={plano.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: indice * 0.06 }}
                    className={`relative flex flex-col rounded-2xl border p-6 ${
                      destaque
                        ? "border-brand-primary bg-brand-primary/5 dark:bg-brand-primary/10"
                        : "border-brand-primary/15 bg-white/70 dark:bg-white/5"
                    }`}
                  >
                    {destaque && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-primary text-white text-[11px] font-bold px-3 py-1 rounded-full">
                        Mais escolhido
                      </span>
                    )}

                    <h4 className="text-lg font-bold">{plano.name}</h4>
                    {plano.tagline && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{plano.tagline}</p>
                    )}

                    <div className="mt-4">
                      <span className="text-3xl font-bold">{formatBRL(valor)}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        {ciclo === "annual" ? "/ano" : "/mês"}
                      </span>
                      {ciclo === "annual" && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                          equivale a {formatBRL(monthlyEquivalent(plano.annual_price_cents))}/mês · economia de{" "}
                          {formatBRL(economia)}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <p className="flex items-center gap-1.5">
                        <Users size={13} className="shrink-0" />
                        {plano.max_active_students
                          ? `Até ${plano.max_active_students.toLocaleString("pt-BR")} usuários ativos`
                          : "Usuários ativos ilimitados"}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Building2 size={13} className="shrink-0" />
                        {plano.max_units === 1 ? "1 unidade escolar" : `Até ${plano.max_units} unidades escolares`}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <CalendarCheck size={13} className="shrink-0" />
                        Implantação: {formatBRL(plano.setup_fee_cents)} (única)
                      </p>
                    </div>

                    <ul className="mt-5 space-y-2 text-sm flex-1">
                      {RECURSOS_BASE.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                          <span>{r}</span>
                        </li>
                      ))}
                      {Object.entries(plano.features || {})
                        .filter(([, ativo]) => ativo)
                        .map(([chave]) => (
                          <li key={chave} className="flex items-start gap-2">
                            <Check size={14} className="text-brand-primary shrink-0 mt-0.5" />
                            <span>{FEATURE_LABELS[chave] || chave}</span>
                          </li>
                        ))}
                    </ul>

                    <button
                      onClick={() => {
                        setForm(f => ({ ...f, plan_interest: plano.id }));
                        setFormAberto(true);
                      }}
                      className={`mt-6 w-full py-2.5 rounded-xl font-semibold text-sm transition cursor-pointer ${
                        destaque
                          ? "bg-brand-primary text-white hover:opacity-90"
                          : "border border-brand-primary text-brand-primary hover:bg-brand-primary/10"
                      }`}
                    >
                      Contratar {plano.name}
                    </button>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Condições comerciais institucionais */}
          {!carregando && catalogo && (
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-brand-primary/15 p-5">
                <BadgePercent className="text-brand-primary mb-2" size={18} />
                <p className="font-semibold text-sm">Pagamento anual</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {catalogo.annualDiscountPercent}% de desconto sobre 12 mensalidades. A taxa de
                  implantação é cobrada separadamente e não entra no desconto.
                </p>
              </div>
              <div className="rounded-2xl border border-brand-primary/15 p-5">
                <Crown className="text-brand-primary mb-2" size={18} />
                <p className="font-semibold text-sm">Escolas Fundadoras</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {catalogo.founders.discountPercent}% por {catalogo.founders.discountMonths} meses para as{" "}
                  {catalogo.founders.totalSlots} primeiras instituições.
                  {catalogo.founders.availableSlots > 0
                    ? ` Restam ${catalogo.founders.availableSlots} vaga(s).`
                    : " Vagas encerradas."}
                </p>
              </div>
              <div className="rounded-2xl border border-brand-primary/15 p-5">
                <Sparkles className="text-brand-primary mb-2" size={18} />
                <p className="font-semibold text-sm">Teste de {catalogo.trialDays} dias</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Sem cobrança durante o teste. Ao final, você escolhe o plano — nada é cobrado
                  automaticamente.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Adicionais institucionais */}
        {!carregando && catalogo && catalogo.addons.length > 0 && (
          <div className="mt-12">
            <h3 className="text-lg font-bold mb-1 flex items-center gap-2">
              <Puzzle size={17} className="text-brand-primary" />
              Recursos adicionais
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Contratados à parte, sem precisar trocar de plano.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {catalogo.addons.map((addon) => {
                const Icone = ICONE_ADDON[addon.id] || Puzzle;
                return (
                  <div key={addon.id} className="rounded-2xl border border-brand-primary/15 p-4 flex gap-3">
                    <Icone className="text-brand-primary shrink-0 mt-0.5" size={18} />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm">{addon.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{addon.description}</p>
                      <p className="text-sm font-bold mt-2">
                        {formatBRL(addon.price_cents)}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          {" "}
                          {addon.unit_label || (addon.billing_type === "monthly" ? "por mês" : "")}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Perguntas frequentes */}
        <div className="mt-12">
          <h3 className="text-lg font-bold mb-4">Perguntas frequentes</h3>
          <div className="space-y-3">
            {[
              {
                q: "Preciso pagar para usar a inteligência artificial?",
                a: "Não. O Assistente Elo é gratuito para todas as contas autenticadas, com ou sem assinatura. Não existe cobrança por uso da IA.",
              },
              {
                q: "Alunos e responsáveis precisam pagar?",
                a: "Quem entra com e-mail @escola.pr.gov.br usa o app sem plano. A contratação institucional é da escola.",
              },
              {
                q: "O que acontece se eu cancelar?",
                a: "Você continua com acesso até o fim do período já pago. Nenhum dado escolar é apagado — eventos, comunicados e históricos permanecem.",
              },
              {
                q: "A taxa de implantação é mensal?",
                a: "Não. Nos planos institucionais ela é cobrada uma única vez, no início, e é separada da mensalidade. A assinatura individual não tem taxa de implantação.",
              },
              {
                q: "Como funciona o teste?",
                a: `São até ${catalogo?.trialDays ?? 30} dias sem cobrança nos planos institucionais. Ao final, a instituição escolhe o plano; nada é cobrado automaticamente.`,
              },
              {
                q: "Posso mudar de plano depois?",
                a: "Sim. O upgrade entra em vigor imediatamente e o downgrade respeita o período já contratado.",
              },
            ].map((faq) => (
              <details key={faq.q} className="rounded-xl border border-brand-primary/15 p-4 group">
                <summary className="font-semibold text-sm cursor-pointer list-none flex items-center justify-between gap-3">
                  {faq.q}
                  <span className="text-brand-primary group-open:rotate-45 transition-transform text-lg leading-none">+</span>
                </summary>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>

        {/* Formulário de demonstração */}
        <div className="mt-12 rounded-2xl border border-brand-primary/20 bg-brand-primary/5 dark:bg-brand-primary/10 p-6">
          <h3 className="text-lg font-bold">Quer ver funcionando antes de decidir?</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 mb-4">
            Agende uma demonstração com a equipe do eloEscola.
          </p>

          {formOk && (
            <div className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/60 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              {formOk}
            </div>
          )}
          {formErro && (
            <div className="mb-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300/60 dark:border-red-800 p-3 text-xs text-red-800 dark:text-red-200">
              {formErro}
            </div>
          )}

          {!formAberto ? (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setFormAberto(true)}
                className="px-4 py-2.5 rounded-xl bg-brand-primary text-white font-semibold text-sm cursor-pointer hover:opacity-90"
              >
                Solicitar demonstração
              </button>
              <button
                onClick={() => onNavigate("feed")}
                className="px-4 py-2.5 rounded-xl border border-brand-primary text-brand-primary font-semibold text-sm cursor-pointer hover:bg-brand-primary/10"
              >
                Ver eventos públicos
              </button>
            </div>
          ) : (
            <form onSubmit={enviarLead} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Seu nome"
                className="px-3 py-2.5 rounded-xl border border-brand-primary/20 bg-white dark:bg-slate-900 text-sm outline-none focus:border-brand-primary"
              />
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="E-mail"
                className="px-3 py-2.5 rounded-xl border border-brand-primary/20 bg-white dark:bg-slate-900 text-sm outline-none focus:border-brand-primary"
              />
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Telefone (opcional)"
                className="px-3 py-2.5 rounded-xl border border-brand-primary/20 bg-white dark:bg-slate-900 text-sm outline-none focus:border-brand-primary"
              />
              <input
                value={form.school_name}
                onChange={(e) => setForm({ ...form, school_name: e.target.value })}
                placeholder="Nome da escola"
                className="px-3 py-2.5 rounded-xl border border-brand-primary/20 bg-white dark:bg-slate-900 text-sm outline-none focus:border-brand-primary"
              />
              <div className="sm:col-span-2 flex gap-3">
                <button
                  type="submit"
                  disabled={enviando}
                  className="px-4 py-2.5 rounded-xl bg-brand-primary text-white font-semibold text-sm cursor-pointer hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
                >
                  {enviando && <Loader2 size={14} className="animate-spin" />}
                  Enviar
                </button>
                <button
                  type="button"
                  onClick={() => setFormAberto(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-500 text-sm cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
