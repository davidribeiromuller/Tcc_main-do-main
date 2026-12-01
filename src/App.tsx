import { useState, useEffect } from "react";
import { signOut } from "firebase/auth";
import { auth } from "./lib/firebase.ts";
import { User, Event } from "./types.ts";
import { defaultEvents, defaultUsers } from "./data/defaultData.ts";
import Splash from "./components/Splash.tsx";
import Login from "./components/Login.tsx";
import Register from "./components/Register.tsx";
import PasswordRecovery from "./components/PasswordRecovery.tsx";
import Feed from "./components/Feed.tsx";
import CalendarView from "./components/CalendarView.tsx";
import Settings from "./components/Settings.tsx";
import Contact from "./components/Contact.tsx";
import EventDetail from "./components/EventDetail.tsx";
import AdminPanel from "./components/AdminPanel.tsx";
import MapView from "./components/MapView.tsx";
import BottomNav from "./components/BottomNav.tsx";
import DesktopNavbar from "./components/DesktopNavbar.tsx";
import MobileHeader from "./components/MobileHeader.tsx";
import WelcomeScreen from "./components/WelcomeScreen.tsx";
import { SchoolDetail } from "./components/SchoolDetail.tsx";
import { SchoolsCatalog } from "./components/SchoolsCatalog.tsx";
import SchoolPortal from "./components/SchoolPortal.tsx";
import AIChatAssistant from "./components/AIChatAssistant.tsx";
import PlansAndPricing from "./components/PlansAndPricing.tsx";
import SchoolSubscription from "./components/SchoolSubscription.tsx";
import MasterPanel from "./components/MasterPanel.tsx";
import BackToDashboardButton from "./components/BackToDashboardButton.tsx";
import { resolverTelaInicial, resolverTelaDoPopState, destinoDoBotaoVoltar } from "./lib/navigation.ts";
import type { ContextoAcoes, CamposEvento } from "./lib/voiceActions.ts";
import { ARAUCARIA_SCHOOLS, SchoolProfile } from "./lib/schoolsData.ts";
import { carregarEscolas } from "./lib/schoolProfilesService.ts";
import { motion, AnimatePresence } from "motion/react";
import { CheckCircle, AlertCircle, CheckCircle2, Info, X, Sparkles, Bot } from "lucide-react";
import logoImg from "./assets/images/logo.jpg";
import { resilientFetch, setupNetworkAutoRecovery, safeAppReload, safeParseJsonResponse } from "./lib/apiResilience.ts";
import { fetchJsonApi } from "./lib/staticHosting.ts";
import { readSavedCoords } from "./lib/geolocation.ts";
import { registerSchoolAccount } from "./lib/schoolAccountService.ts";
import { getSupabaseClient, isSupabaseConfigured, getEffectiveSupabaseUrl } from "./lib/supabase.ts";
import {
  fetchEventsDirectFromSupabase,
  createEventDirectInSupabase,
  updateEventDirectInSupabase,
  deleteEventDirectInSupabase,
  cancelEventDirectInSupabase,
  reactivateEventDirectInSupabase,
} from "./lib/eventsService.ts";
import {
  fetchUsersDirectFromSupabase,
  updateUserDirectInSupabase,
  softDeleteUserDirectInSupabase,
  unblockUserDirectInSupabase,
  permanentDeleteUserDirectInSupabase,
  authenticateUserDirectInSupabase,
  registerUserDirectInSupabase,
  syncOAuthUserDirectInSupabase,
  heartbeatUserDirectInSupabase,
} from "./lib/usersService.ts";
import { resolverAcessoDoUsuario } from "./lib/accountAccessService.ts";
import { dispensaPlanoPorSerAdministrativo } from "./lib/accountAccess.ts";
import { autenticarContaEscolar } from "./lib/schoolAccountsService.ts";
import { canAccessAdminPanel, isChefeAdmin } from "./lib/permissions.ts";
import {
  resolverAutoriaDoEvento,
  formatarCriadoEm,
  notaDaOrigem,
} from "./lib/autoriaEvento.ts";
import { saveUsersCache, readUsersCache } from "./lib/userCache.ts";
import { isEventRetentionExpired } from "./lib/eventLifecycle.ts";
import { confirmarPresenca } from "./lib/participationsService.ts";
import {
  calcularAlteracoes,
  separarAlteracoes,
  salvarCamposLivres,
  criarSolicitacaoDePerfil,
  ROTULOS_CAMPOS,
} from "./lib/profileChangeService.ts";

export default function App() {
  const [resetTokenParam, setResetTokenParam] = useState<string | null>(() => {
    try {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const token = params.get("reset_token") || params.get("token") || params.get("recovery_token");
        if (token) return token;
        if (window.location.hash.includes("token=")) {
          const hashQuery = window.location.hash.split("?")[1] || window.location.hash.substring(1);
          const hashParams = new URLSearchParams(hashQuery);
          const hashToken = hashParams.get("reset_token") || hashParams.get("token") || hashParams.get("recovery_token");
          if (hashToken) return hashToken;
        }
      }
      return null;
    } catch {
      return null;
    }
  });

  const [selectedSchoolSlug, setSelectedSchoolSlug] = useState<string>(() => {
    try {
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/escolas/")) {
        return window.location.pathname.replace("/escolas/", "").split("/")[0] || "julio-szymanski";
      }
    } catch {}
    return "julio-szymanski";
  });
  const [schoolsList, setSchoolsList] = useState<SchoolProfile[]>(ARAUCARIA_SCHOOLS);

  /*
    Pedido de abertura do Assistente Elo vindo de outra tela (hoje, a página
    de planos). O `AIChatAssistant` guarda o próprio `isOpen`; em vez de expor
    refs, quem chama incrementa este contador e o chat reabre.
  */
  const [pedidoAbrirIA, setPedidoAbrirIA] = useState(0);

  const [activeScreen, setActiveScreen] = useState<string>(() => {
    if (resetTokenParam) return "recovery";
    try {
      /*
        Toda a lógica de "onde estou ao abrir o app" mora em
        `lib/navigation.ts` (funções puras, testadas). Antes ela estava
        duplicada aqui e no popstate, e as duas cópias divergiram: a do
        popstate não descontava o prefixo do GitHub Pages e devolvia o usuário
        ao mural.
      */
      const ultima = sessionStorage.getItem("ultima_tela");
      const logado = (() => {
        try {
          return Boolean(localStorage.getItem("local_user"));
        } catch {
          return false;
        }
      })();

      return resolverTelaInicial({
        pathname: window.location.pathname,
        base: import.meta.env?.BASE_URL || "/",
        ultimaTela: ultima,
        logado,
      });
    } catch {}
    return "splash";
  });
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const stored = localStorage.getItem("local_user");
      if (stored) {
        const parsed: User = JSON.parse(stored);
        const cleanEmail = (parsed.email || "").toLowerCase().trim();
        const isDirectorAccount = cleanEmail === "diretoria@helenawysocki.com" || cleanEmail === "davidribeiromuller2009@gmail.com" || parsed.isAdmin === true || parsed.role === "Diretor";
        return {
          ...parsed,
          isAdmin: isDirectorAccount,
          role: isDirectorAccount ? "Diretor" : parsed.role
        };
      }
      return null;
    } catch {
      return null;
    }
  });
  const [impersonatorAdmin, setImpersonatorAdmin] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem("impersonator_admin");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [events, setEvents] = useState<Event[]>(() => {
    try {
      const stored = localStorage.getItem("local_events");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return [];
    } catch {
      return [];
    }
  });
  const [isLoadingEvents, setIsLoadingEvents] = useState<boolean>(true);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [focusedMapEventId, setFocusedMapEventId] = useState<number | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    // `readSavedCoords` descarta posição vencida/sem carimbo de tempo.
    // Antes o App aceitava qualquer JSON com lat/lng, então a coordenada de
    // dias atrás (de outro lugar) continuava valendo como se fosse a atual —
    // era isso que fazia a localização parecer aleatória.
    () => readSavedCoords()
  );
  const [usersList, setUsersList] = useState<User[]>(() => {
    try {
      const parsed = readUsersCache();
      if (parsed && parsed.length > 0) return parsed as User[];
      return defaultUsers;
    } catch {
      return defaultUsers;
    }
  });
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [feedSearchOpen, setFeedSearchOpen] = useState(false);
  const [feedSearchTerm, setFeedSearchTerm] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dark mode theme state & persistence
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const savedTheme = localStorage.getItem("theme_mode");
      if (savedTheme === "dark" || savedTheme === "light") {
        return savedTheme;
      }
      if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
      }
      return "light";
    } catch {
      return "light";
    }
  });

  /*
    Informações das escolas (rodada 26).
    A base é o catálogo estático; se o Chefe Administrador editou algo no
    painel, o override salvo em `school_profiles` entra por cima. Falha de
    leitura é silenciosa: o app continua com os dados do TCC.
  */
  useEffect(() => {
    let cancelado = false;
    void (async () => {
      const { escolas } = await carregarEscolas();
      if (!cancelado && Array.isArray(escolas) && escolas.length > 0) {
        setSchoolsList(escolas);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    document.title = "eloEscola — Portal de Informações e Oportunidades Escolares • Araucária & Curitiba";
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme_mode", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme_mode", "light");
    }
  }, [theme]);

  /**
   * Avisa o App qual é a tela de origem antes de navegar.
   *
   * Existe para o botão de voltar saber para onde ir. `undefined` significa
   * "não sei a origem" — nesse caso o voltar cai no destino natural
   * (dashboard/mural).
   */
  const [telaAnterior, setTelaAnterior] = useState<string | null>(null);

  // Universal Navigation & Browser History Sync (Etapa 7)
  /**
   * @param opcoes.substituir  Troca a entrada atual do histórico em vez de
   *   empilhar uma nova. Usado quando a navegação é consequência de uma ação
   *   (ex.: depois do login ir para o mural) e não um passo do usuário —
   *   assim o botão "voltar" do navegador não devolve a tela de login.
   */
  const navigateTo = (
    screen: string,
    param?: string | number,
    opcoes: { substituir?: boolean } = {}
  ) => {
    setTelaAnterior((atual) => (atual === screen ? atual : activeScreen));
    setActiveScreen(screen);
    try {
      // Lembra a tela para sobreviver a um recarregamento (Splash/refresh).
      // Sem isso o app reabria em "splash" → "welcome" e dava a impressão de
      // voltar sozinho ao início.
      sessionStorage.setItem("ultima_tela", screen);
    } catch {}
    try {
      let path = `/${screen}`;
      if (screen === "welcome") path = "/";
      if (screen === "feed") path = "/feed";
      if (screen === "schools") path = "/escolas";
      if (screen === "schoolDetail" && param) {
        setSelectedSchoolSlug(String(param));
        path = `/escolas/${param}`;
      }
      if (screen === "eventDetail" && selectedEvent) {
        path = `/eventos/${selectedEvent.id}`;
      }
      const estado = { screen, param, slug: screen === "schoolDetail" ? param : undefined };
      if (opcoes.substituir) {
        window.history.replaceState(estado, "", path);
      } else {
        window.history.pushState(estado, "", path);
      }
    } catch (e) {
      console.warn("History pushState notice:", e);
    }
  };

  /**
   * Destino depois de entrar na conta: o Mural de Eventos.
   *
   * `substituir: true` troca a entrada do histórico em vez de empilhar. Sem
   * isso, o botão "voltar" do navegador/celular devolvia o usuário à tela de
   * login logo depois de entrar — o que parece um bug e obriga a refazer o
   * login no caminho de volta.
   */
  const entrarNoApp = () => navigateTo("feed", undefined, { substituir: true });

  /**
   * Uma única restauração da tela, no primeiro carregamento.
   *
   * Se o usuário já estava navegando (ex.: no painel), um refresh não deve
   * jogá-lo no mural. Só vale quando a tela inicial resolvida é de entrada.
   */
  useEffect(() => {
    try {
      const ultima = sessionStorage.getItem("ultima_tela");
      if (!ultima) return;
      setActiveScreen((atual) => {
        if (!["splash", "welcome", "feed"].includes(atual)) return atual;
        // Não restaura telas que exigem contexto (detalhe de escola/evento).
        if (["schoolDetail", "eventDetail"].includes(ultima)) return atual;
        if (!currentUser && !["welcome", "login", "register", "schools", "feed"].includes(ultima)) {
          return atual;
        }
        return ultima;
      });
    } catch {
      /* sessionStorage bloqueado */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * GUARDA DE ROTAS — a trava de verdade no cliente.
   *
   * O redirecionamento depois do login não basta: com a sessão já salva, a
   * pessoa pode digitar /admin ou /feed na URL, ou voltar pelo histórico. Este
   * efeito roda a cada mudança de tela e devolve para os planos quem é conta
   * pessoal sem assinatura vigente.
   *
   * O que NÃO passa por aqui: telas públicas (vitrine, escolas, planos) e
   * contas administrativas, que já têm autorização pela estrutura existente.
   *
   * Isto é barreira de navegação, não de dados: a proteção real está no
   * servidor — `user_subscriptions` tem RLS fechada e a escrita passa pela
   * Edge Function, que confere o JWT.
   */
  useEffect(() => {
    if (!currentUser || currentUser.isGuest) return;
    if (dispensaPlanoPorSerAdministrativo(currentUser)) return;

    // Telas que qualquer pessoa pode ver, com ou sem plano.
    const TELAS_LIVRES = [
      "splash",
      "welcome",
      "login",
      "register",
      "codeSent",
      "recovery",
      "passwordRecovery",
      "plans",
      "schools",
      "schoolDetail",
      "contact",
      /*
        A IA é exceção permanente à exigência de assinatura. Está aqui porque
        esta lista é o único lugar que decide "pode entrar nesta tela" — deixar
        de fora faria o botão "Acessar IA gratuitamente" cair em laço com a
        tela de planos.
      */
      "ia",
    ];
    if (TELAS_LIVRES.includes(activeScreen)) return;

    let cancelado = false;
    void (async () => {
      const acesso = await resolverAcessoDoUsuario(currentUser);
      if (cancelado || acesso.liberado) return;
      /*
        `substituir: true` para o histórico não empilhar a tela bloqueada —
        senão o botão "voltar" ficaria em laço entre a tela e os planos.
      */
      navigateTo("plans", undefined, { substituir: true });
      showToast(
        "Sua conta é pessoal: escolha um plano para usar esta área do eloEscola.",
        "warning"
      );
    })();

    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScreen, currentUser]);

  /*
    Botão "voltar" do navegador e do celular (popstate).

    Regra única, em `lib/navigation.ts`: usa o `state` do histórico quando
    existe; senão tenta a URL (já sem o prefixo do GitHub Pages); senão cai na
    última tela da sessão. Antes havia duas cópias da lógica e a daqui não
    descontava o prefixo — por isso o voltar às vezes jogava o usuário no
    mural.
  */
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      let ultima: string | null = null;
      try {
        ultima = sessionStorage.getItem("ultima_tela");
      } catch {
        /* sessionStorage bloqueado */
      }

      const destino = resolverTelaDoPopState({
        state: (event.state as { screen?: string } | null) ?? null,
        pathname: window.location.pathname,
        base: import.meta.env?.BASE_URL || "/",
        ultimaTela: ultima,
        logado: Boolean(currentUser),
      });

      // Restaura o slug quando se trata do detalhe de uma escola.
      const slugDoEstado = (event.state as { slug?: string } | null)?.slug;
      if (slugDoEstado) setSelectedSchoolSlug(slugDoEstado);

      setActiveScreen(destino);
      try {
        // Mantém a restauração de tela coerente com o que o usuário fez.
        sessionStorage.setItem("ultima_tela", destino);
      } catch {
        /* ignora */
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [currentUser]);

  // Instant Guest Mode Entry without requiring password or CGM (Etapa 2, 5)
  const handleGuestLogin = async (destination: string = "feed") => {
    setIsLoadingAuth(true);
    try {
      const res = await fetchJsonApi("/api/auth/guest-login", { method: "POST" });

      if (res && res.ok) {
        const data = await res.json();
        if (data.user && data.token) {
          setCurrentUser(data.user);
          localStorage.setItem("local_user", JSON.stringify(data.user));
          localStorage.setItem("token", data.token);
          navigateTo(destination);
          showToast("Modo visitante iniciado com sucesso!", "success");
          return;
        }
      }

      // Hospedagem estática (GitHub Pages): não existe backend, então a sessão
      // de convidado é montada no próprio cliente. O nome é sempre "Convidado",
      // nunca um identificador aleatório.
      const guestId = Math.floor(Math.random() * 80000) + 20000;
      const guestUser: User = {
        id: guestId,
        uid: `guest-${guestId}`,
        nome: "Convidado",
        email: `visitante_${guestId}@eloescola.local`,
        foto_perfil: "",
        provider: "local",
        role: "Convidado",
        ativo: true,
        isAdmin: false,
        isGuest: true,
        institution: "eloEscola",
        createdAt: new Date().toISOString(),
      };
      setCurrentUser(guestUser);
      localStorage.setItem("local_user", JSON.stringify(guestUser));
      navigateTo(destination);
      showToast("Modo visitante iniciado com sucesso!", "success");
    } catch (err) {
      navigateTo(destination);
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Dedicated School Institutional Login (Etapa 4)
  const handleInstitutionalLogin = async (identificador: string, password: string) => {
    setIsLoadingAuth(true);
    try {
      const res = await fetchJsonApi("/api/auth/institutional-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identificador, password })
      });

      if (res) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Identificador ou senha institucional incorretos.");
        }
        setCurrentUser(data.user);
        localStorage.setItem("local_user", JSON.stringify(data.user));
        localStorage.setItem("token", data.token);
        entrarNoApp();
        showToast(`Bem-vindo(a), gestão do ${data.user.nome}!`, "success");
        return;
      }

      // Hospedagem estática: valida na tabela própria de contas escolares
      // (`school_accounts`), por identificador OU e-mail. Antes consultava
      // `users` com role "Escola", o que misturava a gestão escolar ao
      // diretório de alunos e permitia entrar com conta bloqueada pela ficha.
      if (!isSupabaseConfigured()) {
        throw new Error("Acesso institucional indisponível: Supabase não configurado.");
      }
      const { user: instUser, error: instErr } = await autenticarContaEscolar(
        identificador,
        password
      );
      if (instUser) {
        setCurrentUser(instUser);
        localStorage.setItem("local_user", JSON.stringify(instUser));
        entrarNoApp();
        showToast(`Bem-vindo(a), gestão do ${instUser.nome}!`, "success");
        return;
      }
      throw new Error(instErr || "Identificador ou senha institucional incorretos.");
    } catch (err: any) {
      setLoginError(err.message || "Erro no acesso institucional.");
      throw err;
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Record user event attendance in permanent profile history (Etapa 9)
  const handleRecordParticipation = async (eventData: {
    id: number;
    title: string;
    location: string;
    date: string;
    time: string;
  }) => {
    if (!currentUser || currentUser.isGuest) {
      showToast("Acesse uma conta para registrar sua presença no histórico permanente do portal.", "info");
      return;
    }
    /*
      Antes isto fazia POST /api/users/:id/participations, rota que só existe no
      servidor Express local. No GitHub Pages (estático) a chamada dava 404 e o
      usuário via "erro ao confirmar". Agora grava direto no Supabase, com
      fallback para o backend e cópia local.
    */
    try {
      const resultado = await confirmarPresenca({
        userId: currentUser.id,
        eventId: eventData.id,
        eventTitle: eventData.title,
        eventLocation: eventData.location,
        eventDate: eventData.date,
        eventTime: eventData.time,
      });

      if (!resultado.sucesso) {
        showToast(resultado.erro || "Não foi possível confirmar sua presença.", "error");
        return;
      }

      if (resultado.jaConfirmado) {
        showToast("Sua presença neste evento já estava confirmada.", "info");
      } else if (resultado.erro) {
        // Salvou localmente, mas não sincronizou: avisa sem chamar de erro.
        showToast(resultado.erro, "warning");
      } else {
        showToast("Presença confirmada e salva permanentemente no seu histórico!", "success");
      }
    } catch (err: any) {
      showToast(err.message || "Erro ao registrar confirmação.", "error");
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  /**
   * Dados de evento pedidos por voz/chat, aguardando revisão no painel.
   *
   * O assistente NUNCA publica: ele só prepara o formulário. Guardamos aqui
   * porque a ação nasce no chat (que pode estar aberto em qualquer tela) e o
   * formulário vive dentro do AdminPanel.
   */
  const [eventoPreRascunho, setEventoPreRascunho] = useState<CamposEvento | null>(null);

  /**
   * Contador que muda quando um compromisso pessoal é criado/removido.
   * O painel usa como dependência para recarregar a tabela sem precisar
   * reabrir a aba.
   */
  const [recarregarPessoais, setRecarregarPessoais] = useState(0);

  /**
   * Descreve a tela atual em texto — é o que o assistente lê em voz alta
   * quando o usuário pede "leia a tela".
   *
   * Feito a partir do estado (e não raspando o DOM) porque o leitor de tela
   * do navegador já faz o DOM: o que faltava era um resumo curto e falado,
   * com a informação que importa em cada tela.
   */
  const descreverTelaAtual = (): string => {
    const nomeTela: Record<string, string> = {
      welcome: "Tela de introdução do eloEscola",
      feed: "Mural de Eventos",
      schools: "Catálogo de Escolas",
      schoolDetail: "Detalhes da escola",
      eventDetail: "Detalhes do evento",
      calendar: "Calendário",
      map: "Mapa",
      settings: "Configurações",
      admin: "Painel de Controle",
      contact: "Contato",
      login: "Tela de Entrar",
      register: "Tela de Cadastro",
      schoolPortal: "Portal da Escola",
    };

    const partes: string[] = [];
    partes.push(nomeTela[activeScreen] ?? `Tela ${activeScreen}`);
    partes.push(`Tema ${theme === "dark" ? "escuro" : "claro"}.`);

    if (currentUser) {
      partes.push(`Você está conectado como ${currentUser.nome}.`);
    } else {
      partes.push("Você não está conectado.");
    }

    if (activeScreen === "feed" || activeScreen === "welcome") {
      const agora = new Date();
      const proximos = events
        .filter((e) => {
          const data = new Date(e.year, e.month, e.day);
          return data >= new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
        })
        .sort(
          (a, b) =>
            new Date(a.year, a.month, a.day).getTime() - new Date(b.year, b.month, b.day).getTime()
        )
        .slice(0, 3);

      if (proximos.length > 0) {
        partes.push(
          `Próximos eventos: ${proximos
            .map((e) => `${e.title}, em ${e.day} de ${new Date(e.year, e.month, 1).toLocaleDateString("pt-BR", { month: "long" })}`)
            .join("; ")}.`
        );
      } else {
        partes.push("Não há eventos futuros cadastrados no momento.");
      }
    }

    if (activeScreen === "schools") {
      partes.push(`São ${ARAUCARIA_SCHOOLS.length} escolas de Araucária disponíveis para consulta.`);
    }

    if (activeScreen === "map") {
      partes.push(
        "O mapa mostra os eventos e escolas próximos. Use o botão de localização para centralizar em você."
      );
    }

    if (activeScreen === "admin") {
      partes.push(
        canAccessAdminPanel(currentUser)
          ? "No painel você pode gerenciar usuários, eventos e sugestões."
          : "Esta tela é restrita ao Chefe Administrador."
      );
    }

    partes.push(
      "Você pode dizer: leia a tela, ativar modo escuro, abrir o mapa, ou criar um evento."
    );

    return partes.join(" ");
  };

  /** Contexto entregue ao Assistente Elo para ele poder agir. */
  const contextoAcoes: ContextoAcoes = {
    temaAtual: theme,
    alternarTema: () => {
      const novo = theme === "dark" ? "light" : "dark";
      setTheme(novo);
      return novo;
    },
    navegar: (tela) => navigateTo(tela),
    descreverTela: descreverTelaAtual,
    pararLeitura: () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* navegador sem suporte */
      }
    },
    preencherEvento: (campos) => {
      // Não grava nada: só leva o usuário ao painel com o formulário pronto
      // para revisão. Publicar continua sendo decisão humana.
      setEventoPreRascunho(campos);
      navigateTo("admin");
    },
    usuario: currentUser,
  };

  // Toast notification system
  const [toast, setToast] = useState<{ message: string; type: "error" | "success" | "warning" | "info" } | null>(null);

  const showToast = (message: string, type: "error" | "success" | "warning" | "info" = "error") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 4500);
  };

  // Load events directly from backend and Supabase
  const loadEvents = async (): Promise<boolean> => {
    setIsLoadingEvents(true);

    // 1. Tentar primeiro via endpoint backend /api/events (que consulta o Postgres do Supabase)
    try {
      /*
        `fetchJsonApi` devolve `null` imediatamente em hospedagem estática.
        Antes, `/api/events` era chamado mesmo no GitHub Pages: a rota não
        existe, o host devolve 404 e o console enchia de
        "Failed to load resource: 404" a cada carregamento e a cada troca de
        tela. O fallback do Supabase já fazia o trabalho — agora ele é o
        caminho normal, sem erro na rede.
      */
      const res = await fetchJsonApi("/api/events");
      if (!res) throw new Error("sem backend local (hospedagem estática)");
      const parsed = await safeParseJsonResponse<{ events?: Event[] }>(res);
      if (parsed.ok && parsed.data && Array.isArray(parsed.data.events)) {
        const incomingEvents = parsed.data.events;
        // Lista vazia também é resultado válido: reflete o banco real.
        // Retenção de 3 dias: eventos vencidos saem do app mesmo que o
        // backend ainda os devolva.
        const validos = incomingEvents.filter((e: Event) => !isEventRetentionExpired(e));
        setEvents(validos);
        localStorage.setItem("local_events", JSON.stringify(validos));
        setIsLoadingEvents(false);
        return true;
      }
    } catch (error) {
      console.warn("[loadEvents] Backend /api/events falhou ou demorou:", error);
    }

    // 2. Consulta direta via cliente Supabase (REST/PostgREST)
    // IMPORTANTE: uma resposta válida com 0 linhas é um resultado legítimo
    // (por exemplo, o último evento acabou de ser excluído). Tratá-la como
    // falha mantinha o evento já apagado visível na tela para sempre.
    try {
      const { events: directEvents, error: directErr } = await fetchEventsDirectFromSupabase();
      if (!directErr && Array.isArray(directEvents)) {
        setEvents(directEvents);
        localStorage.setItem("local_events", JSON.stringify(directEvents));
        setIsLoadingEvents(false);
        return true;
      }
    } catch (supabaseErr) {
      console.warn("[loadEvents] Consulta direta ao Supabase falhou:", supabaseErr);
    }

    // 3. Fallback de cache local prévio se houver
    try {
      const stored = localStorage.getItem("local_events");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // O cache local pode conter eventos que já foram excluídos.
          setEvents(parsed.filter((e: Event) => !isEventRetentionExpired(e)));
          setIsLoadingEvents(false);
          return true;
        }
      }
    } catch (e) {
      console.warn("[loadEvents] Erro ao carregar cache local:", e);
    }

    setIsLoadingEvents(false);
    return false;
  };

  // Load all users for admin: prioritiza consulta direta ao banco de dados Supabase
  const loadAllUsers = async (customToken?: string) => {
    // 1. Tentar carregar TODOS os usuários diretamente do banco Supabase
    try {
      if (isSupabaseConfigured()) {
        const { users: dbUsers, error: dbError } = await fetchUsersDirectFromSupabase();
        if (!dbError && Array.isArray(dbUsers) && dbUsers.length > 0) {
          setUsersList(dbUsers);
          saveUsersCache(dbUsers);
          return;
        }
      }
    } catch (directErr) {
      console.warn("[loadAllUsers] Consulta direta ao Supabase falhou:", directErr);
    }

    // 2. Se falhar ou estiver com backend Express disponível (ambiente local)
    try {
      const token = customToken || (await getAuthToken()) || "";
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await resilientFetch("/api/users", { headers, retries: 1, retryDelay: 400 });
      const parsed = await safeParseJsonResponse<{ users?: User[] }>(res);
      if (parsed.ok && parsed.data?.users && Array.isArray(parsed.data.users) && parsed.data.users.length > 0) {
        setUsersList(parsed.data.users);
        saveUsersCache(parsed.data.users);
        return;
      }
    } catch (error) {
      console.warn("Backend não respondeu /api/users, usando cache seguro:", error);
    }

    // 3. Safe fallback from local storage
    try {
      const parsed = readUsersCache();
      if (parsed && parsed.length > 0) {
        setUsersList(parsed as User[]);
        return;
      }
      setUsersList(defaultUsers);
      saveUsersCache(defaultUsers);
    } catch {
      setUsersList(defaultUsers);
    }
  };

  // Synchronize state with Supabase Auth & Local Session
  useEffect(() => {
    // 1. Recover local user session if present
    const savedUserStr = localStorage.getItem("local_user");
    if (savedUserStr) {
      try {
        const parsed = JSON.parse(savedUserStr);
        if (parsed && parsed.email) {
          setCurrentUser(parsed);
        }
      } catch (err) {
        console.warn("[App] Failed parsing stored user:", err);
      }
    }

    // 2. Proactively connect to backend and sync database events & users on app startup
    const syncDatabaseOnEntry = async () => {
      try {
        fetch("/api/db-status").catch(() => {});
      } catch {}
      const eventsOk = await loadEvents();
      if (!eventsOk) {
        console.warn("[App] Primeira leitura falhou. Tentando recarregar dados automaticamente...");
        await loadEvents();
      }
      await loadAllUsers();
    };

    syncDatabaseOnEntry();

    // 3. Listen for Supabase Auth state changes and recover active session
    let supabaseSubscription: { unsubscribe: () => void } | null = null;
    try {
      if (isSupabaseConfigured()) {
        const supabase = getSupabaseClient();

        const initSession = async () => {
          // Exchange code for session if present in URL (top-level redirect flow)
          const urlParams = new URLSearchParams(window.location.search);
          const code = urlParams.get("code");
          if (code) {
            try {
              await supabase.auth.exchangeCodeForSession(code);
              window.history.replaceState({}, document.title, window.location.pathname);
            } catch (codeErr) {
              console.warn("[App] code exchange error on mount:", codeErr);
            }
          }

          // Check if there is an active session (e.g. from OAuth redirect)
          try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user && session.user.email) {
              handleAuthenticatedGoogleUser({
                email: session.user.email,
                displayName: session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email.split("@")[0],
                photoURL: session.user.user_metadata?.avatar_url || "",
                uid: session.user.id
              });
            }
          } catch (err) {
            console.warn("[App] Supabase getSession error:", err);
          }
        };
        initSession();

        const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
          if (session?.user && session.user.email) {
            handleAuthenticatedGoogleUser({
              email: session.user.email,
              displayName: session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email.split("@")[0],
              photoURL: session.user.user_metadata?.avatar_url || "",
              uid: session.user.id
            });
          } else if (event === "SIGNED_OUT") {
            setCurrentUser(null);
            localStorage.removeItem("local_user");
            setActiveScreen((curr) => (curr !== "splash" && curr !== "register" && curr !== "codeSent" ? "welcome" : curr));
          }
        });
        supabaseSubscription = data.subscription;
      }
    } catch (sbErr) {
      console.warn("[App] Supabase auth listener init skipped:", sbErr);
    }

    // 4. Listen for OAuth completion from popup/external window
    const handleOAuthMessage = async (event: MessageEvent) => {
      if (event.data?.type === "GOOGLE_OAUTH_SUCCESS") {
        try {
          if (isSupabaseConfigured()) {
            const supabase = getSupabaseClient();
            if (event.data.search && event.data.search.includes("code=")) {
              const urlParams = new URLSearchParams(event.data.search);
              const code = urlParams.get("code");
              if (code) {
                await supabase.auth.exchangeCodeForSession(code);
              }
            }
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user && session.user.email) {
              await handleAuthenticatedGoogleUser({
                email: session.user.email,
                displayName: session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email.split("@")[0],
                photoURL: session.user.user_metadata?.avatar_url || "",
                uid: session.user.id
              });
            }
          }
        } catch (msgErr) {
          console.error("Error processing OAuth callback message:", msgErr);
        }
      }
    };
    window.addEventListener("message", handleOAuthMessage);

    // Auto-sync on network reconnection (conecta de novo à internet)
    const cleanupNetwork = setupNetworkAutoRecovery(() => {
      loadEvents();
      if (currentUser?.isAdmin || activeScreen === "admin") {
        loadAllUsers();
      }
      showToast("Conexão restabelecida. Dados da escola atualizados com sucesso.", "success");
    });

    // Auto-sync on window focus (when user switches back to tab)
    const handleFocusSync = () => {
      loadEvents();
      if (currentUser?.isAdmin || activeScreen === "admin") {
        loadAllUsers();
      }
    };
    window.addEventListener("focus", handleFocusSync);

    // Periodic automatic background synchronization every 20 seconds
    const syncInterval = setInterval(() => {
      loadEvents();
      if (currentUser?.isAdmin || activeScreen === "admin") {
        loadAllUsers();
      }
    }, 20000);

    return () => {
      supabaseSubscription?.unsubscribe();
      window.removeEventListener("message", handleOAuthMessage);
      cleanupNetwork();
      window.removeEventListener("focus", handleFocusSync);
      clearInterval(syncInterval);
    };
  }, []);

  // Reload events & users automatically when changing screens
  useEffect(() => {
    loadEvents();
    if (activeScreen === "admin" || currentUser?.isAdmin) {
      loadAllUsers();
    }
  }, [activeScreen, currentUser?.isAdmin]);

  // Periodic heartbeat to track when user is active in the application ("Ativo a...")
  useEffect(() => {
    if (!currentUser) return;

    const pingActivity = async () => {
      const nowIso = new Date().toISOString();
      
      // Update local storage and currentUser state timestamp
      setCurrentUser((prev) => {
        if (!prev) return null;
        const updated = { ...prev, lastActiveAt: nowIso };
        try {
          localStorage.setItem("local_user", JSON.stringify(updated));
        } catch {}
        return updated;
      });

      // Update in local usersList
      setUsersList((prevList) =>
        prevList.map((u) => (u.id === currentUser.id || u.email === currentUser.email ? { ...u, lastActiveAt: nowIso } : u))
      );

      // Ping server heartbeat & Supabase direct heartbeat
      if (isSupabaseConfigured()) {
        heartbeatUserDirectInSupabase(currentUser.id || currentUser.email).catch(() => {});
      }
      try {
        const token = (await getAuthToken()) || "";
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;

        await fetch("/api/users/heartbeat", {
          method: "POST",
          headers
        });
      } catch (err) {
        // silent fail in offline mode
      }
    };

    // Ping on mount
    pingActivity();

    // Ping every 2 minutes
    const interval = setInterval(pingActivity, 120000);
    return () => clearInterval(interval);
  }, [currentUser?.id, currentUser?.email]);

  // Helper: Synchronize authenticated Google user with database
  const handleAuthenticatedGoogleUser = async (googleUser: {
    email: string | null;
    displayName?: string | null;
    photoURL?: string | null;
    uid?: string;
    getIdToken?: () => Promise<string>;
  }) => {
    try {
      setIsLoadingAuth(true);
      setLoginError(null);

      const userEmail = (googleUser.email || "").trim().toLowerCase();
      if (!userEmail) {
        throw new Error("Conta Google sem e-mail associado.");
      }

      const userName = googleUser.displayName || userEmail.split("@")[0].replace(/[._]/g, " ");
      const userPhoto = googleUser.photoURL || "";
      const uid = googleUser.uid || "google-uid-" + Math.floor(Math.random() * 88888 + 10000);
      const token = googleUser.getIdToken
        ? await googleUser.getIdToken()
        : `google-${uid}|Aluno|${encodeURIComponent(userName)}|${encodeURIComponent(userEmail)}`;

      // Query database to identify profile and permissions
      let res: Response | null = null;
      let synchronizedUser: User | null = null;

      // 1. Tentar sincronizar diretamente com o Supabase (garante dados reais no GitHub Pages)
      if (isSupabaseConfigured()) {
        try {
          const { user: directSyncedUser } = await syncOAuthUserDirectInSupabase({
            email: userEmail,
            nome: userName,
            foto_perfil: userPhoto,
            uid: uid
          });
          if (directSyncedUser) {
            synchronizedUser = directSyncedUser;
          }
        } catch (sbSyncErr) {
          console.warn("[Google Auth] Erro ao sincronizar diretamente com o Supabase:", sbSyncErr);
        }
      }

      // 2. Se backend local responder, sincroniza também com o backend
      if (!synchronizedUser) {
        try {
          res = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              email: userEmail,
              nome: userName,
              foto_perfil: userPhoto,
              role: "Aluno"
            })
          });

          if (res && res.ok) {
            const contentType = res.headers.get("content-type");
            if (contentType && contentType.includes("application/json")) {
              const data = await res.json();
              synchronizedUser = data.user;
            }
          }
        } catch (e) {
          console.warn("[Google Auth] Server lookup fallback:", e);
        }
      }

      if (!synchronizedUser) {
        // Fallback if network issue with backend
        const isDirector = userEmail === "diretoria@helenawysocki.com" || userEmail.includes("diretor");
        synchronizedUser = {
          id: Date.now(),
          uid: uid,
          nome: userName,
          email: userEmail,
          foto_perfil: userPhoto,
          ativo: true,
          isAdmin: isDirector,
          role: isDirector ? "Diretor" : "Aluno",
          provider: "google",
          institution: "Escola estadual Helena Wysocki"
        };
      }

      setCurrentUser(synchronizedUser);
      localStorage.setItem("local_user", JSON.stringify(synchronizedUser));

      if (synchronizedUser.isAdmin) {
        await loadAllUsers(token);
      }

      await loadEvents();

      /*
        NÃO forçar "feed" aqui.
        ---------------------------------------------------------------
        Este handler roda em TODO evento de autenticação, inclusive
        TOKEN_REFRESHED e INITIAL_SESSION — que o Supabase dispara sozinho,
        a cada ~50 minutos e também quando a aba volta a ficar visível. Como
        ele chamava setActiveScreen("feed"), o usuário era jogado de volta ao
        mural no meio do cadastro de um evento, da leitura de uma escola ou de
        uma busca no mapa. Era esse o "volta para a tela de início do nada".

        Agora só redireciona quem ainda está numa tela de entrada — quem já
        está navegando fica onde está.
      */
      /*
        Portão de acesso por tipo de conta.
        -----------------------------------
        Conta institucional (@escola.pr.gov.br) e conta administrativa passam
        direto. Conta pessoal sem assinatura vigente vai para a tela de planos
        que já existe — não para uma nova. A checagem roda depois de
        sincronizar o usuário, para usar o `id` real do banco.

        A guarda de rotas (efeito separado) repete a checagem a cada troca de
        tela, para que ninguém entre digitando a URL.
      */
      const acesso = await resolverAcessoDoUsuario(synchronizedUser);
      const precisaDePlano = !acesso.liberado && !dispensaPlanoPorSerAdministrativo(synchronizedUser);

      setActiveScreen((atual) => {
        const telasDeEntrada = ["splash", "welcome", "login", "register", "codeSent", "passwordRecovery"];
        const deveRedirecionar = telasDeEntrada.includes(atual);
        if (precisaDePlano) return "plans";
        // Mantém a tela no sessionStorage coerente com o que está na tela.
        return deveRedirecionar ? "feed" : atual;
      });

      showToast(`Bem-vindo(a), ${synchronizedUser.nome}! Conectado via Google.`, "success");
    } catch (err: any) {
      console.error("[Google Auth] Synchronization error:", err);
      showToast(err?.message || "Erro ao conectar conta Google.", "error");
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Trigger official Google Authentication directly via Supabase Auth
  const handleGoogleLogin = async () => {
    try {
      setIsLoadingAuth(true);
      setLoginError(null);

      if (!isSupabaseConfigured()) {
        const errorMsg = "Configuração do Supabase ausente ou incompleta. Verifique a URL do projeto e a Anon Key.";
        setLoginError(errorMsg);
        showToast(errorMsg, "error");
        setIsLoadingAuth(false);
        return;
      }

      const activeUrl = getEffectiveSupabaseUrl();

      // Pré-validação de conectividade com o domínio Supabase antes de redirecionar
      // Isso impede que o usuário caia na tela de erro do navegador (DNS_PROBE_FINISHED_NXDOMAIN)
      try {
        const testController = new AbortController();
        const testTimeout = setTimeout(() => testController.abort(), 3500);
        await fetch(`${activeUrl}/auth/v1/health`, {
          method: "GET",
          mode: "no-cors",
          signal: testController.signal,
        });
        clearTimeout(testTimeout);
      } catch (dnsOrNetworkErr: any) {
        console.error("[Supabase Auth] Erro ao conectar ao domínio Supabase:", dnsOrNetworkErr);
        const domainMatch = activeUrl.match(/^https?:\/\/([^/?#]+)/i);
        const hostDomain = domainMatch ? domainMatch[1] : activeUrl;
        
        const friendlyMsg = `O servidor de autenticação '${hostDomain}' está inacessível (DNS_PROBE_FINISHED_NXDOMAIN). O projeto no Supabase pode estar pausado por inatividade ou a URL está desatualizada. Restaure o projeto no painel do Supabase (https://supabase.com/dashboard) ou configure a URL correta.`;
        setLoginError(friendlyMsg);
        showToast(`Domínio Supabase inacessível: ${hostDomain}`, "error");
        setIsLoadingAuth(false);
        return;
      }

      // ESTA URL DEVE SER IDÊNTICA À CADASTRADA NO REDIRECT URIS DO SUPABASE
      // No GitHub Pages, deve apontar exatamente para o repositório 'https://davidribeiromuller.github.io/Tcc_main-do-main/'
      const isGitHubPages = typeof window !== "undefined" && window.location.hostname.includes("github.io");
      const redirectUri = isGitHubPages
        ? "https://davidribeiromuller.github.io/Tcc_main-do-main/"
        : `${window.location.origin}/auth/callback`;

      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUri,
          queryParams: {
            prompt: "select_account",
            access_type: "offline"
          }
        }
      });

      if (error) {
        console.error("Erro ao iniciar login Google:", error);
        throw error;
      }

      if (data?.url) {
        const isInIframe = window.self !== window.top;
        if (isInIframe) {
          window.open(data.url, "_blank");
        } else {
          window.location.assign(data.url);
        }
      }
    } catch (error: any) {
      console.error("Falha no login Google:", error);
      const msg = error?.message || "Não foi possível iniciar o login com Google. Tente novamente.";
      setLoginError(msg);
      showToast(msg, "error");
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Helper to generate or fetch token
  const getAuthToken = async (): Promise<string | null> => {
    if (isSupabaseConfigured()) {
      try {
        const supabase = getSupabaseClient();
        const { data } = await supabase.auth.getSession();
        if (data?.session?.access_token) {
          return data.session.access_token;
        }
      } catch (e) {
        console.warn("Could not get Supabase access_token:", e);
      }
    }
    if (auth?.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch (e) {
        console.warn("Could not get Firebase idToken:", e);
      }
    }
    if (currentUser) {
      if (currentUser.provider === "google") {
        return `google-${currentUser.uid}|${currentUser.role || 'Aluno'}|${encodeURIComponent(currentUser.nome || '')}|${encodeURIComponent(currentUser.email || '')}|${encodeURIComponent(currentUser.foto_perfil || '')}`;
      }
      return `local-${currentUser.uid}|${currentUser.role || 'Aluno'}|${encodeURIComponent(currentUser.nome || '')}|${encodeURIComponent(currentUser.email || '')}`;
    }
    return null;
  };

  // Switch/Impersonate user session (Admin feature)
  const handleImpersonateUser = (targetUser: User) => {
    if (currentUser && !impersonatorAdmin) {
      setImpersonatorAdmin(currentUser);
      localStorage.setItem("impersonator_admin", JSON.stringify(currentUser));
    }
    setCurrentUser(targetUser);
    localStorage.setItem("local_user", JSON.stringify(targetUser));
    setActiveScreen("feed");
    showToast(`Acessando a conta de ${targetUser.nome || targetUser.email}`, "success");
  };

  const handleStopImpersonating = () => {
    if (impersonatorAdmin) {
      const adminToRestore = impersonatorAdmin;
      setCurrentUser(adminToRestore);
      localStorage.setItem("local_user", JSON.stringify(adminToRestore));
      setImpersonatorAdmin(null);
      localStorage.removeItem("impersonator_admin");
      setActiveScreen("admin");
      showToast("Você retornou para sua conta de Administrador!", "success");
    }
  };

  // local login with password verification support & static fallback
  const handleLocalLogin = async (email: string, password?: string) => {
    try {
      setIsLoadingAuth(true);
      setLoginError(null);
      
      let res: Response | null = null;
      try {
        res = await fetchJsonApi("/api/auth/local-login-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ email, password })
        });
      } catch (netErr) {
        res = null;
      }

      if (res && res.ok) {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const data = await res.json();
          const synchronizedUser = { ...data.user, provider: "local" };
          setCurrentUser(synchronizedUser);
          localStorage.setItem("local_user", JSON.stringify(synchronizedUser));

          if (synchronizedUser.isAdmin) {
            await loadAllUsers(data.token);
          }
          showToast(`Bem-vindo(a) de volta, ${synchronizedUser.nome}!`, "success");
          entrarNoApp();
          return;
        }
      } else if (res && (res.status === 401 || res.status === 403 || res.status === 404)) {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const errorData = await res.json().catch(() => ({}));
          let message = errorData.error || "E-mail ou senha incorretos.";
          if (res.status === 401) {
            message = "Credenciais inválidas. Verifique seu e-mail/CGM e a senha digitada.";
          } else if (res.status === 404) {
            message = "Usuário não encontrado. Verifique se o e-mail ou CGM está correto ou crie uma nova conta.";
          } else if (res.status === 403) {
            message = "Sua conta está desativada. Entre em contato com a diretoria escolar.";
          }
          setLoginError(message);
          showToast(message, "error");
          return;
        }
      } else if (res && res.status >= 500) {
        /*
          RODADA 42 — 503 do servidor NÃO pode cair no cache local.

          Antes, uma resposta 503 ("o servidor não alcança o banco") não
          entrava em nenhum dos ramos: o código seguia para o caminho 2
          (consulta direta, bloqueada pela RLS) e depois para o caminho 3 — o
          cache JSON com usuários de demonstração. Resultado: com o banco fora,
          o login "funcionava" com dados que não existem, e o painel do ADM
          abria vazio ou com gente fictícia.

          Agora paramos aqui e mostramos o motivo real, que o servidor já
          mandou pronto (inclui a dica de que a conta não foi apagada).
        */
        const corpo = (await res.json().catch(() => ({}))) as any;
        const message =
          corpo?.error ||
          "O servidor está no ar, mas não conseguiu falar com o banco de dados. Tente novamente em instantes.";
        setLoginError(message);
        showToast(message, "error");
        return;
      } else if (res && res.status === 400) {
        // 400 = pedido inválido (e-mail/senha ausentes). Também não é caso de
        // tentar outro caminho: insistir só esconde o problema.
        const corpo = (await res.json().catch(() => ({}))) as any;
        const message = corpo?.error || "Preencha e-mail e senha para entrar.";
        setLoginError(message);
        showToast(message, "error");
        return;
      }

      // 2. Autenticação direta no banco Supabase (Ambiente GitHub Pages / Produção)
      if (isSupabaseConfigured()) {
        const { user: authUser, error: authErr } = await authenticateUserDirectInSupabase(email, password);
        if (authUser) {
          setCurrentUser(authUser);
          localStorage.setItem("local_user", JSON.stringify(authUser));
          if (authUser.isAdmin) {
            await loadAllUsers();
          }
          await loadEvents();
          showToast(`Bem-vindo(a) de volta, ${authUser.nome}!`, "success");
          entrarNoApp();
          return;
        } else if (authErr) {
          setLoginError(authErr);
          showToast(authErr, "error");
          return;
        }
      }

      // 3. Fallback de cache local seguro se offline
      const cleanEmail = email.trim().toLowerCase();
      let localUsersList: User[] = defaultUsers;
      try {
        const cached = readUsersCache();
        if (cached && cached.length > 0) {
          localUsersList = cached as User[];
        } else {
          saveUsersCache(defaultUsers);
        }
      } catch {}

      // Nunca inventar conta a partir do e-mail digitado: isso criava um
      // usuário fantasma com senha padrão sempre que o e-mail não existia.
      const found = localUsersList.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!found) {
        const notFoundMsg =
          "Usuário não encontrado. Verifique o e-mail digitado ou crie uma nova conta.";
        setLoginError(notFoundMsg);
        showToast(notFoundMsg, "error");
        return;
      }

      if (found.ativo === false) {
        const blockedMsg = "Sua conta escolar está desativada. Procure a direção da escola.";
        setLoginError(blockedMsg);
        showToast(blockedMsg, "error");
        return;
      }

      // O cache local não guarda mais senhas (ver src/lib/userCache.ts). Se
      // recebemos uma senha digitada e o backend/Supabase não validou, não há
      // como autenticar offline: exigimos login online em vez de liberar acesso.
      if (password) {
        const offlineAuthMsg =
          "Não foi possível validar sua senha sem conexão. Conecte-se à internet e tente novamente.";
        setLoginError(offlineAuthMsg);
        showToast(offlineAuthMsg, "error");
        return;
      }

      setCurrentUser(found);
      localStorage.setItem("local_user", JSON.stringify(found));
      showToast(`Bem-vindo(a) de volta, ${found.nome}!`, "success");
      entrarNoApp();
    } catch (err: any) {
      console.error(err);
      const offlineMsg = "Erro de autenticação. Verifique suas credenciais.";
      setLoginError(offlineMsg);
      showToast(offlineMsg, "error");
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Perform Register user details
  const handleRegister = async (data: {
    nome: string;
    email: string;
    password?: string;
    cpf?: string;
    phone?: string;
    birthdate?: string;
    gender?: string;
    role?: string;
    institution?: string;
    /** Campo removido do cadastro (rodada 18); mantido no tipo por compatibilidade. */
    matricula?: string;
    personalEmail?: string;
  }): Promise<{ success: boolean; error?: string; fieldErrors?: Record<string, string> }> => {
    try {
      setIsLoadingAuth(true);
      setLoginError(null);

      // `fetchJsonApi` evita o falso-positivo do GitHub Pages, que devolve
      // index.html com status 200 para rotas /api inexistentes.
      let res: Response | null = null;
      try {
        res = await fetchJsonApi("/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(data)
        });
      } catch (netErr) {
        res = null;
      }

      if (res && res.ok) {
        const resData = await res.json().catch(() => ({}));
        const synchronizedUser = resData.user;
        setCurrentUser(synchronizedUser);
        localStorage.setItem("local_user", JSON.stringify(synchronizedUser));
        entrarNoApp();
        setLoginError(null);
        showToast("Conta escolar criada com sucesso!", "success");
        // Load events and user lists in background without stalling the screen transition
        loadAllUsers();
        loadEvents();
        return { success: true };
      } else if (res) {
        const resData = await res.json().catch(() => ({}));
        const errorMsg = resData.error || "Este e-mail já está cadastrado ou ocorreu um erro ao registrar.";
        setLoginError(errorMsg);
        showToast(errorMsg, "error");
        return { success: false, error: errorMsg };
      }

      // 2. Gravação direta no Supabase (GitHub Pages)
      //      Cadastro escolar completo: valida CPF/matrícula/e-mail institucional
      //      e confere o vínculo prévio carregado pela escola.
      if (isSupabaseConfigured()) {
        const { user: newUser, error: regError, fieldErrors } = await registerSchoolAccount(
          data as any
        );
        if (newUser) {
          setCurrentUser(newUser);
          localStorage.setItem("local_user", JSON.stringify(newUser));
          entrarNoApp();
          showToast(
            "Conta escolar criada! No primeiro acesso, troque sua senha provisória.",
            "success"
          );
          // O cadastro deu certo: a mensagem de erro anterior precisa sumir,
          // senão o Register a reintroduz ao remontar (registerError).
          setLoginError(null);
          loadEvents();
          loadAllUsers();
          return { success: true };
        } else if (regError) {
          setLoginError(regError);
          showToast(regError, "error");
          return { success: false, error: regError, fieldErrors };
        }
      }

      // Local storage fallback for GitHub Pages / static hosting
      const cleanEmail = data.email.trim().toLowerCase();
      let localUsersList: User[] = defaultUsers;
      try {
        const cached = readUsersCache();
        if (cached && cached.length > 0) localUsersList = cached as User[];
      } catch {}

      const existing = localUsersList.find(u => u.email.toLowerCase() === cleanEmail);
      if (existing) {
        const errorMsg = "Este e-mail já está cadastrado no sistema escolar.";
        setLoginError(errorMsg);
        showToast(errorMsg, "error");
        return { success: false, error: errorMsg };
      }

      const newUser: User = {
        id: Date.now(),
        uid: `local-${Date.now()}`,
        email: cleanEmail,
        password: data.password || "senha123",
        nome: data.nome,
        cpf: data.cpf || "",
        phone: data.phone || "",
        birthdate: data.birthdate || "",
        gender: data.gender || "Não informado",
        foto_perfil: "",
        provider: "local",
        role: data.role || "Aluno",
        ativo: true,
        isAdmin: data.role === "Diretor",
        institution: data.institution || "Escola estadual Helena Wysocki",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      localUsersList.push(newUser);
      saveUsersCache(localUsersList);
      setCurrentUser(newUser);
      localStorage.setItem("local_user", JSON.stringify(newUser));
      entrarNoApp();
      showToast("Conta escolar criada com sucesso!", "success");
      return { success: true };
    } catch (err: any) {
      const errorMsg = err?.message || "Erro de conexão ao realizar cadastro escolar. Tente novamente.";
      setLoginError(errorMsg);
      showToast(errorMsg, "error");
      return { success: false, error: errorMsg };
    } finally {
      setIsLoadingAuth(false);
    }
  };

  // Update own user profile
  /**
   * Salvar perfil (rodada 25).
   * -------------------------------------------------------------------------
   * Duas vias, definidas com o usuário:
   *
   *  - **foto de perfil** e **telefone para contato** gravam na hora;
   *  - **nome, e-mail, CPF, data de nascimento, gênero, instituição e
   *    cargo** viram uma solicitação que só é aplicada depois que um
   *    Funcionário ADM aprova no painel.
   *
   * Antes esta função chamava `PUT /api/users/profile` — backend Express que
   * não existe no GitHub Pages. Sem token, `res` ficava `null`, caía no catch
   * e revertia o estado: "Falha ao salvar perfil. O estado anterior foi
   * restaurado". Nada chegava ao banco.
   *
   * Agora o caminho principal é o Supabase direto (por `uid`, que é único).
   * O backend local continua como reserva para quando estiver disponível.
   */
  const handleUpdateProfile = async (profileData: Partial<Record<string, any>>) => {
    if (!currentUser) return;

    const alteracoes = calcularAlteracoes(currentUser, profileData);
    if (alteracoes.length === 0) {
      showToast("Nenhuma alteração para salvar.", "info");
      return;
    }

    const { livres, sujeitas } = separarAlteracoes(alteracoes);
    let usuarioAtualizado: User | null = null;
    const falhas: string[] = [];

    // 1. Campos livres — foto e telefone — aplicam imediatamente.
    if (livres.length > 0) {
      const { user, error } = await salvarCamposLivres(currentUser.id, livres);
      if (!error && user) {
        usuarioAtualizado = { ...user, provider: currentUser.provider };
      } else {
        console.warn("[handleUpdateProfile] Falha ao salvar campos livres:", error);
        falhas.push(
          `Não foi possível salvar ${livres.map((a) => ROTULOS_CAMPOS[a.campo]).join(", ").toLowerCase()}.`
        );
      }
    }

    // 2. Campos que exigem aprovação — viram solicitação.
    let solicitacaoCriada = false;
    if (sujeitas.length > 0) {
      const { solicitacao, error } = await criarSolicitacaoDePerfil({
        user: currentUser,
        alteracoes: sujeitas,
      });
      if (!error && solicitacao) {
        solicitacaoCriada = true;
      } else {
        console.warn("[handleUpdateProfile] Falha ao criar solicitação:", error);
        falhas.push("Não foi possível registrar a solicitação de alteração.");
      }
    }

    // 3. Reflete no estado local só o que realmente mudou.
    if (usuarioAtualizado) {
      setCurrentUser(usuarioAtualizado);
      try {
        localStorage.setItem("local_user", JSON.stringify(usuarioAtualizado));
      } catch {}
      if (canAccessAdminPanel(usuarioAtualizado)) {
        await loadAllUsers();
      }
    }

    // 4. Feedback honesto: uma mensagem por via, nunca "tudo salvo" pela metade.
    if (falhas.length > 0) {
      showToast(falhas.join(" "), "error");
      throw new Error(falhas.join(" "));
    }

    if (solicitacaoCriada && livres.length > 0) {
      showToast(
        "Foto e telefone atualizados. As demais alterações foram enviadas para aprovação de um ADM.",
        "success"
      );
    } else if (solicitacaoCriada) {
      showToast(
        "Alterações enviadas para aprovação de um ADM. Seu perfil será atualizado após a confirmação.",
        "success"
      );
    } else {
      showToast("Perfil atualizado com sucesso!", "success");
    }
  };

  // Add event
  const handleAddEvent = async (eventData: any) => {
    /*
      Registra QUEM criou o evento. Antes o banco guardava só `creator_id` e o
      administrador via "Diretoria Escolar", genérico — sem nome, uma auditoria
      não responde a pergunta que importa.
    */
    const comAutor = {
      ...eventData,
      creatorId: currentUser?.id ?? eventData?.creatorId,
      creatorName: currentUser?.nome ?? eventData?.creatorName ?? null,
      creatorEmail: currentUser?.email ?? eventData?.creatorEmail ?? null,
      // Quem cria já está publicando; se no futuro houver aprovação de
      // terceiros, `authorizedBy*` continua livre para ser preenchido.
      authorizedByName: eventData?.authorizedByName ?? null,
      authorizedByEmail: eventData?.authorizedByEmail ?? null,
    };
    eventData = comAutor;

    try {
      // 1. Tentar salvar diretamente no Supabase (GitHub Pages / Produção)
      if (isSupabaseConfigured()) {
        const { success, error: sbErr } = await createEventDirectInSupabase(eventData);
        if (success) {
          await loadEvents();
          showToast("Evento adicionado à agenda escolar com sucesso!", "success");
          return;
        }
        if (sbErr) console.warn("[handleAddEvent] Supabase direto avisou:", sbErr);
      }

      // 2. Tentar via backend local se disponível
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await fetchJsonApi("/api/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(eventData),
        });
      }

      if (res && res.ok) {
        await loadEvents();
        showToast("Evento adicionado à agenda escolar com sucesso!", "success");
        return;
      }

      throw new Error("Não foi possível salvar o evento no banco de dados.");
    } catch (error: any) {
      console.error("Error writing event:", error);
      await loadEvents();
      showToast("Erro ao salvar evento no banco de dados. Tente novamente.", "error");
      throw error;
    }
  };

  // Delete event
  /**
   * Cancela um evento sem apagar.
   *
   * Chamado pela tela de detalhe do evento. O evento continua na lista, com
   * `isCanceled`, e o motivo fica em `requirements` — quem já se inscreveu
   * abre o evento e vê por que não vai acontecer.
   */
  const handleCancelEvent = async (eventId: number, motivo: string) => {
    if (!isSupabaseConfigured()) {
      throw new Error("O banco de dados não está configurado neste ambiente.");
    }
    const { success, error } = await cancelEventDirectInSupabase(eventId, motivo);
    if (!success) {
      throw new Error(error?.message || "Não foi possível cancelar o evento.");
    }
    await loadEvents();
    showToast("Evento cancelado.", "success");
  };

  const handleReactivateEvent = async (eventId: number) => {
    if (!isSupabaseConfigured()) {
      throw new Error("O banco de dados não está configurado neste ambiente.");
    }
    const { success, error } = await reactivateEventDirectInSupabase(eventId);
    if (!success) {
      throw new Error(error?.message || "Não foi possível reativar o evento.");
    }
    await loadEvents();
    showToast("Evento reativado.", "success");
  };

  const handleDeleteEvent = async (eventId: number) => {
    const previousEvents = [...events];
    try {
      setIsDeletingEvent(true);

      // 1. Tentar remover diretamente no Supabase
      if (isSupabaseConfigured()) {
        const { success } = await deleteEventDirectInSupabase(eventId);
        if (success) {
          await loadEvents();
          showToast("Evento removido com sucesso.", "info");
          // NÃO trocar de tela: excluir um evento é uma ação do painel, e mandar
          // o admin para o feed fazia parecer que o app "voltava ao início"
          // depois de cada exclusão.
          return;
        }
      }

      // 2. Tentar via backend
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/events/${eventId}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        await loadEvents();
        showToast("Evento removido com sucesso.", "info");
        // Permanecer na tela atual (painel/feed), sem redirecionar.
        return;
      }

      // Se falhou: manter o evento visível e restaurar lista
      setEvents(previousEvents);
      await loadEvents();
      showToast("Não foi possível remover o evento no banco de dados.", "error");
      throw new Error("Erro ao excluir evento");
    } catch (error: any) {
      console.error("Error deleting event:", error);
      setEvents(previousEvents);
      await loadEvents();
      showToast("Falha ao excluir evento. A ação foi revertida e o evento foi mantido.", "error");
      throw error;
    } finally {
      setIsDeletingEvent(false);
    }
  };

  // Update event (Admin / Director / Creator)
  const handleUpdateEvent = async (eventId: number, eventData: Partial<Event>) => {
    const previousEvents = [...events];
    const previousSelected = selectedEvent ? { ...selectedEvent } : null;

    try {
      // 1. Tentar atualizar diretamente no Supabase
      if (isSupabaseConfigured()) {
        const { success } = await updateEventDirectInSupabase(eventId, eventData);
        if (success) {
          await loadEvents();
          if (selectedEvent && selectedEvent.id === eventId) {
            setSelectedEvent((prev) => (prev ? { ...prev, ...eventData } : null));
          }
          showToast("Evento atualizado com sucesso no banco de dados!", "success");
          return;
        }
      }

      // 2. Tentar via backend
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/events/${eventId}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(eventData),
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        const data = await res.json().catch(() => ({}));
        const updatedEvent = data?.event;
        await loadEvents();
        if (updatedEvent && selectedEvent && (selectedEvent.id === eventId || selectedEvent.id === updatedEvent.id)) {
          setSelectedEvent(updatedEvent);
        }
        showToast("Evento atualizado com sucesso no banco de dados!", "success");
        return;
      }

      // Falha ao salvar: restaurar dados anteriores reais e re-sincronizar com o banco
      setEvents(previousEvents);
      setSelectedEvent(previousSelected);
      await loadEvents();
      showToast("Não foi possível salvar alterações no evento.", "error");
      throw new Error("Falha ao salvar evento");
    } catch (error: any) {
      console.error("Error updating event:", error);
      setEvents(previousEvents);
      setSelectedEvent(previousSelected);
      await loadEvents();
      showToast("Falha na comunicação com o banco. O estado anterior do evento foi restaurado.", "error");
      throw error;
    }
  };

  /**
   * Trava defensiva: gestão de perfis/dados de usuário é EXCLUSIVA do Chefe
   * Administrador. Funcionários só cadastram eventos e sugestões de eventos.
   * A UI já esconde as ações; esta guarda protege contra chamadas indevidas.
   */
  const ensureChefeAdmin = (acao: string): boolean => {
    if (isChefeAdmin(currentUser)) return true;
    console.warn(`[Permissão] Ação bloqueada (${acao}): requer Chefe Administrador.`);
    showToast(
      "Ação restrita ao Chefe Administrador. Funcionários podem cadastrar eventos e sugestões.",
      "error"
    );
    return false;
  };

  // Admin: Update another user role/privileges
  const handleAdminUpdateUser = async (userId: number, updateData: any) => {
    if (!ensureChefeAdmin("editar usuário")) return;
    const previousUsers = [...usersList];
    const targetUser = usersList.find(u => u.id === userId);
    const enrichedData = {
      ...updateData,
      email: updateData.email || targetUser?.email,
      uid: updateData.uid || targetUser?.uid,
      nome: updateData.nome || targetUser?.nome,
    };

    // Atualização otimista imediata na interface
    setUsersList(prev =>
      prev.map(u => {
        if (u.id === userId || (enrichedData.email && (u.email || '').toLowerCase() === enrichedData.email.toLowerCase())) {
          return { ...u, ...enrichedData };
        }
        return u;
      })
    );

    try {
      // 1. Salvar diretamente no Supabase (GitHub Pages / Produção)
      if (isSupabaseConfigured()) {
        const { user: updatedUser, error: sbError } = await updateUserDirectInSupabase(userId, enrichedData);
        if (!sbError && updatedUser) {
          setUsersList(prev => {
            const updated = prev.map(u => (u.id === userId || u.id === updatedUser.id ? { ...u, ...updatedUser } : u));
            try { saveUsersCache(updated); } catch {}
            return updated;
          });
          await loadAllUsers();
          showToast("Cargo e permissões do usuário atualizados com sucesso no banco!", "success");
          return;
        }
        if (sbError) console.warn("[handleAdminUpdateUser] Supabase direto avisou:", sbError);
      }

      // 2. Tentar via backend local
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/users/${userId}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(enrichedData),
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        const responseData = await res.json().catch(() => ({}));
        const updatedDbUser = responseData?.user;
        if (updatedDbUser) {
          setUsersList(prev => {
            const updated = prev.map(u => {
              if (
                u.id === userId ||
                u.id === updatedDbUser.id ||
                (updatedDbUser.email && (u.email || '').toLowerCase() === updatedDbUser.email.toLowerCase())
              ) {
                return { ...u, ...updatedDbUser };
              }
              return u;
            });
            try {
              saveUsersCache(updated);
            } catch {}
            return updated;
          });
        }
        await loadAllUsers(token || "");
        showToast("Permissões e dados do usuário atualizados com sucesso!", "success");
        return;
      }

      // Falha: reverter estado e consultar dados do banco
      const detail = res ? await res.json().catch(() => ({})) : null;
      setUsersList(previousUsers);
      await loadAllUsers(token || "");
      const errorMsg = detail?.error || "Não foi possível atualizar o usuário no banco de dados.";
      showToast(errorMsg, "error");
      throw new Error(errorMsg);
    } catch (error: any) {
      console.error("Admin user modification failed:", error);
      setUsersList(previousUsers);
      await loadAllUsers();
      showToast(error?.message || "Erro ao modificar permissões. Estado anterior restaurado.", "error");
      throw error;
    }
  };

  // Admin: Delete user from database (Soft delete / Block)
  const handleAdminDeleteUser = async (userId: number) => {
    if (!ensureChefeAdmin("bloquear usuário")) return;
    const previousUsers = [...usersList];
    const targetUser = usersList.find(u => u.id === userId);
    const targetEmail = targetUser?.email || "";

    try {
      // 1. Tentar direto no Supabase
      if (isSupabaseConfigured()) {
        const { success } = await softDeleteUserDirectInSupabase(userId, targetEmail);
        if (success) {
          await loadAllUsers();
          showToast("Conta escolar bloqueada com sucesso no banco.", "info");
          return;
        }
      }

      // 2. Tentar via backend
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/users/${userId}?email=${encodeURIComponent(targetEmail)}`, {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: targetEmail }),
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        await loadAllUsers(token || "");
        showToast("Conta escolar bloqueada com sucesso.", "info");
        return;
      }

      // Falha: reverter estado e re-sincronizar com banco
      setUsersList(previousUsers);
      await loadAllUsers(token || "");
      showToast("Não foi possível bloquear este usuário.", "error");
      throw new Error("Falha ao bloquear usuário");
    } catch (error: any) {
      console.error("Admin deletion failed:", error);
      setUsersList(previousUsers);
      await loadAllUsers();
      showToast("Erro ao bloquear usuário. A ação foi revertida.", "error");
      throw error;
    }
  };

  // Admin: Unblock user
  const handleAdminUnblockUser = async (userId: number) => {
    if (!ensureChefeAdmin("desbloquear usuário")) return;
    const previousUsers = [...usersList];
    const targetUser = usersList.find(u => u.id === userId);
    const targetEmail = targetUser?.email || "";

    try {
      // 1. Tentar direto no Supabase
      if (isSupabaseConfigured()) {
        const { success } = await unblockUserDirectInSupabase(userId, targetEmail);
        if (success) {
          await loadAllUsers();
          showToast("Conta escolar desbloqueada com sucesso no banco!", "success");
          return;
        }
      }

      // 2. Tentar via backend
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/users/${userId}/unblock?email=${encodeURIComponent(targetEmail)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: targetEmail }),
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        await loadAllUsers(token || "");
        showToast("Conta escolar desbloqueada com sucesso!", "success");
        return;
      }

      // Falha: reverter estado e re-sincronizar com banco
      setUsersList(previousUsers);
      await loadAllUsers(token || "");
      showToast("Não foi possível desbloquear o usuário.", "error");
      throw new Error("Falha ao desbloquear usuário");
    } catch (error: any) {
      console.error("Admin unblock failed:", error);
      setUsersList(previousUsers);
      await loadAllUsers();
      showToast("Erro ao desbloquear usuário. A ação foi revertida.", "error");
      throw error;
    }
  };

  // Admin: Permanent Delete user
  const handleAdminPermanentDeleteUser = async (userId: number) => {
    if (!ensureChefeAdmin("excluir usuário")) return;
    const previousUsers = [...usersList];
    const targetUser = usersList.find(u => u.id === userId);
    const targetEmail = targetUser?.email || "";

    try {
      // 1. Tentar direto no Supabase
      if (isSupabaseConfigured()) {
        const { success } = await permanentDeleteUserDirectInSupabase(userId, targetEmail);
        if (success) {
          await loadAllUsers();
          showToast("Conta escolar excluída definitivamente do banco!", "info");
          return;
        }
      }

      // 2. Tentar via backend
      const token = await getAuthToken();
      let res: Response | null = null;
      if (token) {
        res = await resilientFetch(`/api/users/${userId}/permanent?email=${encodeURIComponent(targetEmail)}`, {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: targetEmail }),
          retries: 1,
          retryDelay: 400,
        });
      }

      if (res && res.ok) {
        await loadAllUsers(token || "");
        showToast("Conta escolar excluída definitivamente!", "info");
        return;
      }

      // Falha: manter usuário e restaurar lista
      setUsersList(previousUsers);
      await loadAllUsers(token || "");
      showToast("Não foi possível excluir o usuário permanentemente.", "error");
      throw new Error("Falha ao excluir usuário");
    } catch (error: any) {
      console.error("Admin permanent deletion failed:", error);
      setUsersList(previousUsers);
      await loadAllUsers();
      showToast("Erro ao excluir usuário. A ação foi desfeita e o usuário mantido.", "error");
      throw error;
    }
  };

  // Sign out
  const handleLogout = async () => {
    try {
      if (isSupabaseConfigured()) {
        const supabase = getSupabaseClient();
        await supabase.auth.signOut();
      }
    } catch (e) {
      console.warn("Supabase signOut error:", e);
    }
    const firebaseUser = auth?.currentUser;
    if (firebaseUser && auth) {
      await signOut(auth).catch(() => {});
    }
    localStorage.removeItem("local_user");
    localStorage.removeItem("impersonator_admin");
    setCurrentUser(null);
    setActiveScreen("welcome");
    showToast("Sessão encerrada com sucesso.", "info");
  };

  /*
    Rolagem normal de aplicativo (rodada 21).
    ---------------------------------------------------------------------------
    Existe UM scroller: o documento (`html`). Cada troca de tela volta a
    rolagem para o topo, porque o scroll é global — sem isso, sair de uma
    tabela longa do painel e abrir o mural cairia no meio do conteúdo.
  */
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    } catch {
      /* navegador sem scrollTo com objeto */
    }
  }, [activeScreen]);

  /**
   * Autoria exibida no DETALHE do evento — só para o Chefe Administrador.
   *
   * Rodada 57: *"em cada evento adicionado, deve aparecer o nome e a conta de
   * quem o adicionou e quando adicionou, mas só para essa categoria da
   * hierarquia, independente se foi um adm mestre que adicionou"*.
   *
   * A regra fica AQUI, num lugar só: sai `null` para todo mundo que não é
   * Chefe, e o `EventDetail` nem renderiza o bloco. `isChefeAdmin` é a mesma
   * função que decide o painel — não foi criada uma segunda noção de
   * "hierarquia mais alta".
   *
   * A resolução do nome (incluindo os eventos antigos, sem `creator_name`)
   * está em `lib/autoriaEvento.ts`, testada sem React.
   */
  const autoriaVisivelPara = (ev: Event | null) => {
    if (!ev || !isChefeAdmin(currentUser)) return null;
    const autoria = resolverAutoriaDoEvento(ev, usersList ?? []);
    return {
      nome: autoria.nome,
      conta: autoria.conta,
      criadoEm: autoria.criadoEm ? formatarCriadoEm(autoria.criadoEm) : null,
      nota: notaDaOrigem(autoria),
    };
  };

  return (
    <div
      id="app-root-container"
      className="app-viewport relative flex flex-col bg-brand-bg-light text-brand-text-light min-h-[100dvh]"
    >
      <AnimatePresence mode="wait">
        
        {activeScreen === "splash" && (
          <motion.div
            key="splash-screen"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50"
          >
            <Splash onComplete={() => setActiveScreen(resetTokenParam ? "recovery" : (currentUser ? "feed" : "welcome"))} />
          </motion.div>
        )}

        {activeScreen === "welcome" && (
          <motion.div
            key="welcome-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            /*
              Introdução (rodada 23): bloco de conteúdo comum. A rolagem é a
              do documento — nenhum scroller próprio, nenhum `absolute`, sem
              `overscroll-behavior` que segure o gesto.
            */
            className="app-screen welcome-scroll"
          >
            <WelcomeScreen
              onNavigate={navigateTo}
              currentUser={currentUser}
              onLogout={handleLogout}
              onGuestLogin={handleGuestLogin}
              onSelectSchool={(slug) => navigateTo("schoolDetail", slug)}
              events={events}
              theme={theme}
              onToggleTheme={toggleTheme}
            />
          </motion.div>
        )}

        {activeScreen === "login" && (
          <motion.div
            key="login-screen"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="app-screen"
          >
            <Login
              onGoogleLogin={handleGoogleLogin}
              onLocalLogin={handleLocalLogin}
              onGuestLogin={handleGuestLogin}
              onInstitutionalLogin={handleInstitutionalLogin}
              onNavigate={navigateTo}
              isLoading={isLoadingAuth}
              loginError={loginError}
              clearLoginError={() => setLoginError(null)}
            />
          </motion.div>
        )}

        {activeScreen === "register" && (
          <motion.div
            key="register-screen"
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            className="app-screen"
          >
            <Register
              onRegister={handleRegister}
              onNavigate={navigateTo}
              isLoading={isLoadingAuth}
              registerError={loginError}
            />
          </motion.div>
        )}

        {(activeScreen === "recovery" || activeScreen === "codeSent") && (
          <motion.div
            key="recovery-screen"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="app-screen"
          >
            <PasswordRecovery
              onNavigate={navigateTo}
              initialToken={resetTokenParam}
              onSuccessNotice={(msg) => showToast(msg, "success")}
            />
          </motion.div>
        )}

        {/* LOGGED IN & GUEST NAVIGATION SHELLS */}
        {/*
          RODADA 55 — a causa da "tela vazia".

          Esta condição decide se o miolo do app é montado. Ela listava só as
          telas escolares: `plans`, `ia`, `subscription`, `masterFinance` e
          `schoolPortal` ficavam DE FORA. Só que os ramos `activeScreen ===
          "plans"` (e os outros quatro) estão DENTRO deste bloco, nas linhas
          seguintes — dentro de um `AnimatePresence` que nunca era montado.

          Resultado: ao navegar para `/planos`, a guarda trocava a tela para
          `plans`, nada era renderizado (fundo vazio) e o aviso laranja
          aparecia, porque o toast é renderizado fora deste bloco. Era o
          mesmo sintoma relatado duas vezes, e a correção anterior (rodada 53)
          não podia resolver: ela arrumou o conteúdo de uma tela que o App
          nunca chegava a montar.

          A lista abaixo agora é a mesma dos ramos que existem no
          `AnimatePresence`. Se um ramo novo for criado sem entrar aqui, o
          teste `test-round55-telas-comerciais.mjs` falha.
        */}
        {[
          "feed", "schools", "schoolDetail", "calendar", "admin", "settings",
          "contact", "eventDetail", "map",
          /* Telas comerciais e institucionais (rodada 45/53) */
          "plans", "ia", "subscription", "masterFinance", "schoolPortal",
        ].includes(activeScreen) && (
          <div className="w-full min-h-[100dvh] flex flex-col">
            {/* Impersonation Return Banner */}
            {impersonatorAdmin && (
              <div className="bg-amber-500 text-slate-900 px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm font-medium z-50 shadow-md border-b border-amber-600">
                <div className="flex items-center gap-2 truncate">
                  <span className="bg-amber-900 text-amber-100 px-2 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-wider shrink-0">
                    Modo Administrador
                  </span>
                  <span className="truncate">
                    Acessando conta de: <strong>{currentUser?.nome || currentUser?.email}</strong>
                  </span>
                </div>
                <button
                  onClick={handleStopImpersonating}
                  className="shrink-0 ml-3 px-3 py-1 bg-white text-slate-900 rounded-xl font-bold hover:bg-slate-100 active:scale-95 transition-all shadow cursor-pointer text-xs flex items-center gap-1.5"
                >
                  <span>Voltar para Administrador</span>
                </button>
              </div>
            )}

            <MobileHeader
              activeScreen={activeScreen}
              onNavigate={navigateTo}
              currentUser={currentUser}
              onLogout={handleLogout}
              theme={theme}
              onToggleTheme={toggleTheme}
              canAccessAdmin={canAccessAdminPanel(currentUser)}
            />

            <DesktopNavbar 
              activeScreen={activeScreen} 
              onNavigate={navigateTo} 
              currentUser={currentUser} 
              onLogout={handleLogout} 
              canAccessAdmin={canAccessAdminPanel(currentUser)}
              theme={theme}
              onToggleTheme={toggleTheme}
              onSearchClick={() => {
                navigateTo("feed");
                setFeedSearchOpen((prev) => !prev);
              }}
            />
            
            <div className="w-full flex-1 relative">
              <AnimatePresence mode="wait">
                {activeScreen === "feed" && (
                  <motion.div
                    key="feed-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <Feed
                      events={events}
                      isLoading={isLoadingEvents}
                      onReload={loadEvents}
                      onSelectEvent={(event) => {
                        setSelectedEvent(event);
                        navigateTo("eventDetail");
                      }}
                      onNavigate={navigateTo}
                      isAdmin={currentUser?.isAdmin || false}
                      currentUser={currentUser}
                      searchOpen={feedSearchOpen}
                      setSearchOpen={setFeedSearchOpen}
                      searchTerm={feedSearchTerm}
                      setSearchTerm={setFeedSearchTerm}
                      onOpenMap={(eventId?: number) => {
                        if (eventId) {
                          setFocusedMapEventId(eventId);
                        } else {
                          setFocusedMapEventId(null);
                        }
                        navigateTo("map");
                      }}
                      onUserCoordsChange={setUserCoords}
                      onEventoPessoalCriado={() => {
                        // O painel lê direto do banco quando abre a aba; nada a
                        // sincronizar aqui além de manter o contador coerente.
                        setRecarregarPessoais((n) => n + 1);
                      }}
                    />
                  </motion.div>
                )}

                {activeScreen === "schools" && (
                  <motion.div
                    key="schools-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <SchoolsCatalog
                      schools={schoolsList}
                      onSelectSchool={(slug) => navigateTo("schoolDetail", slug)}
                    />
                  </motion.div>
                )}

                {activeScreen === "schoolDetail" && (
                  <motion.div
                    key="school-detail-tab"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="app-screen"
                  >
                    <SchoolDetail
                      school={
                        schoolsList.find((e) => e.slug === selectedSchoolSlug) ||
                        schoolsList[0] ||
                        ARAUCARIA_SCHOOLS[0]
                      }
                      currentUser={currentUser}
                      onBack={() => navigateTo("schools")}
                      onRecordParticipation={handleRecordParticipation}
                      onNavigateToEvent={(id) => {
                        const ev = events.find((e) => e.id === id);
                        if (ev) setSelectedEvent(ev);
                        navigateTo("eventDetail");
                      }}
                    />
                  </motion.div>
                )}

                {activeScreen === "map" && (
                  <motion.div
                    key="map-tab"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="app-screen"
                  >
                    <MapView
                      events={events}
                      initialSelectedEventId={focusedMapEventId}
                      userCoords={userCoords}
                      onUserCoordsChange={setUserCoords}
                      onSelectEvent={(event) => {
                        setSelectedEvent(event);
                        navigateTo("eventDetail");
                      }}
                      onSelectSchool={(slug) => navigateTo("schoolDetail", slug)}
                      onNavigateBack={() => navigateTo("feed")}
                    />
                  </motion.div>
                )}

                {activeScreen === "calendar" && (
                  <motion.div
                    key="calendar-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <CalendarView
                      events={events}
                      onAddEvent={handleAddEvent}
                      onSelectEvent={(event) => {
                        setSelectedEvent(event);
                        navigateTo("eventDetail");
                      }}
                      userRole={currentUser?.role}
                      currentUser={currentUser}
                      onNavigate={navigateTo}
                    />
                  </motion.div>
                )}

                {activeScreen === "admin" && (
                  <motion.div
                    key="admin-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <AdminPanel
                      usersList={usersList}
                      events={events}
                      onUpdateUser={handleAdminUpdateUser}
                      onDeleteUser={handleAdminDeleteUser}
                      onUnblockUser={handleAdminUnblockUser}
                      onPermanentDeleteUser={handleAdminPermanentDeleteUser}
                      onImpersonateUser={handleImpersonateUser}
                      onAddEvent={handleAddEvent}
                      onUpdateEvent={handleUpdateEvent}
                      onDeleteEvent={handleDeleteEvent}
                      onSelectEvent={setSelectedEvent}
                      currentUser={currentUser}
                      onShowToast={showToast}
                      onRefreshEvents={() => { void loadEvents(); }}
                      theme={theme}
                      onToggleTheme={toggleTheme}
                      preRascunho={eventoPreRascunho}
                      onConsumirPreRascunho={() => setEventoPreRascunho(null)}
                      recarregarPessoais={recarregarPessoais}
                    />
                  </motion.div>
                )}

                {/*
                  Rodada 45 — telas comerciais. Seguem exatamente o mesmo padrão
                  de `motion.div` das telas escolares acima, e ficam no mesmo
                  ponto da árvore: é só mais um ramo do `activeScreen`.
                  Nenhum roteador novo foi introduzido: `navigateTo()` e o mapa
                  de `lib/navigation.ts` continuam sendo a única navegação.
                */}
                {activeScreen === "plans" && (
                  <motion.div
                    key="plans-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <PlansAndPricing onNavigate={navigateTo} onAbrirIA={() => setPedidoAbrirIA((n) => n + 1)} />
                  </motion.div>
                )}

                {/*
                  Rodada 53 — rota /ia. Não é uma segunda IA: esta tela pede
                  ao mesmo `AIChatAssistant` que já existe que se abra, e mostra
                  o contexto de que a IA é gratuita. Se a pessoa fechar o chat,
                  continua aqui com a explicação e o botão de reabrir.
                */}
                {activeScreen === "ia" && (
                  <motion.div
                    key="ia-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <div className="max-w-3xl mx-auto w-full px-5 sm:px-6 py-8">
                      <div className="rounded-2xl border border-emerald-300/70 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 p-6 text-center">
                        <div className="inline-flex w-12 h-12 rounded-2xl bg-emerald-600 text-white items-center justify-center mb-3">
                          <Sparkles size={22} />
                        </div>
                        <h1 className="text-xl sm:text-2xl font-bold text-emerald-900 dark:text-emerald-200">
                          Assistente Elo — gratuito
                        </h1>
                        <p className="text-sm text-emerald-800 dark:text-emerald-300 mt-2 max-w-lg mx-auto">
                          A inteligência artificial do eloEscola não exige plano nem assinatura.
                          Este acesso vale para qualquer conta autenticada.
                        </p>
                        <button
                          onClick={() => setPedidoAbrirIA((n) => n + 1)}
                          className="mt-5 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer inline-flex items-center gap-2"
                        >
                          <Bot size={16} /> ABRIR O ASSISTENTE
                        </button>
                        <div className="mt-4">
                          <button
                            onClick={() => navigateTo("plans")}
                            className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 underline cursor-pointer"
                          >
                            Ver planos das outras funcionalidades
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeScreen === "subscription" && (
                  <motion.div
                    key="subscription-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    {/*
                      A restrição de quem vê o quê é do servidor (Edge Function
                      confere JWT + memberships). `canManage` aqui só decide se
                      a tela mostra os controles ou o aviso de área restrita —
                      nunca é a única barreira.
                    */}
                    <SchoolSubscription
                      onNavigate={navigateTo}
                      schoolSlug={selectedSchoolSlug}
                      canManage={isChefeAdmin(currentUser)}
                    />
                  </motion.div>
                )}

                {activeScreen === "masterFinance" && (
                  <motion.div
                    key="master-finance-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <MasterPanel onNavigate={navigateTo} />
                  </motion.div>
                )}

                {activeScreen === "schoolPortal" && (
                  <motion.div
                    key="school-portal-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <SchoolPortal
                      currentUser={currentUser}
                      events={events}
                      onNavigate={navigateTo}
                      onLogout={handleLogout}
                      onAddEvent={handleAddEvent}
                      onShowToast={showToast}
                    />
                  </motion.div>
                )}

                {activeScreen === "settings" && (
                  <motion.div
                    key="settings-tab"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="app-screen"
                  >
                    <Settings
                      user={currentUser}
                      events={events}
                      onUpdateProfile={handleUpdateProfile}
                      onNavigate={navigateTo}
                      onLogout={handleLogout}
                      theme={theme}
                      onToggleTheme={toggleTheme}
                      onShowToast={showToast}
                    />
                  </motion.div>
                )}

                {activeScreen === "contact" && (
                  <motion.div
                    key="contact-view"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="app-screen"
                  >
                    <Contact onNavigate={navigateTo} />
                  </motion.div>
                )}

                {activeScreen === "eventDetail" && selectedEvent && (
                  <motion.div
                    key="event-detail-view"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="app-screen"
                  >
                    <EventDetail
                      event={selectedEvent}
                      currentUser={currentUser}
                      /* Rodada 57 — autoria só para o Chefe Administrador. */
                      autoria={autoriaVisivelPara(selectedEvent)}
                      onNavigateBack={() => navigateTo("feed")}
                      onDeleteEvent={handleDeleteEvent}
                      onCancelEvent={handleCancelEvent}
                      onReactivateEvent={handleReactivateEvent}
                      onUpdateEvent={handleUpdateEvent}
                      isDeleting={isDeletingEvent}
                      onOpenMap={(eventId: number) => {
                        setFocusedMapEventId(eventId);
                        navigateTo("map");
                      }}
                      onUserCoordsChange={setUserCoords}
                      userCoords={userCoords}
                      onShowToast={showToast}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Menu Navigation Footer */}
            {["feed", "schools", "calendar", "admin", "settings"].includes(activeScreen) && (
              <BottomNav
                activeTab={activeScreen}
                onTabChange={navigateTo}
                isAdmin={canAccessAdminPanel(currentUser)}
              />
            )}
          </div>
        )}

      </AnimatePresence>

      {/* Floating Toast Notification Bar */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[90%] sm:w-auto min-w-[280px]"
          >
            <div
              className={`p-4 rounded-2xl shadow-xl border flex items-start gap-3 backdrop-blur-md ${
                toast.type === "error"
                  ? "bg-red-500/95 text-white border-red-600"
                  : toast.type === "success"
                  ? "bg-emerald-600/95 text-white border-emerald-700"
                  : toast.type === "warning"
                  ? "bg-amber-500/95 text-white border-amber-600"
                  : "bg-slate-800/95 text-white border-slate-700"
              }`}
            >
              {toast.type === "error" && <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />}
              {toast.type === "success" && <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />}
              {toast.type === "warning" && <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />}
              {toast.type === "info" && <Info className="w-5 h-5 shrink-0 mt-0.5" />}

              <div className="flex-1 text-xs font-medium leading-relaxed pr-1">
                {toast.message}
              </div>

              <button
                type="button"
                onClick={() => setToast(null)}
                className="opacity-80 hover:opacity-100 p-0.5 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/*
        Botão de voltar ao dashboard na tela de introdução.

        A introdução é a primeira tela ao abrir o app, e o menu só existe nas
        outras telas — então quem caía ali (por logout, por link direto ou por
        clique na marca) ficava sem caminho de volta ao painel, principalmente
        no celular. Com isso, a volta funciona por toque, pela seta do
        navegador e pelo botão "voltar" do próprio aparelho (ver o listener de
        `popstate`, que restaura a tela empilhada no histórico).
      */}
      <BackToDashboardButton
        telaAnterior={telaAnterior}
        podeVerDashboard={Boolean(currentUser) && canAccessAdminPanel(currentUser)}
        naIntroducao={activeScreen === "welcome"}
        /*
          Rodada 55 — telas comerciais não têm barra de navegação inferior.
          Nelas o botão vale para qualquer pessoa logada (o destino é o mural).
        */
        telaLivre={
          Boolean(currentUser) &&
          ["plans", "ia", "subscription", "masterFinance"].includes(activeScreen)
        }
        onVoltar={() => {
          const destino = destinoDoBotaoVoltar({
            telaAnterior,
            podeVerDashboard: Boolean(currentUser) && canAccessAdminPanel(currentUser),
            logado: Boolean(currentUser),
          });
          // `substituir`: sai da introdução sem deixá-la no histórico, para o
          // "voltar" seguinte não trazer o usuário de volta a ela.
          navigateTo(destino, undefined, { substituir: true });
        }}
      />

      {/* Assistente Elo Virtual Floating Assistant */}
      <AIChatAssistant
        contextoAcoes={contextoAcoes}
        eventos={events}
        nomeUsuario={currentUser?.nome}
        pedidoAbrir={pedidoAbrirIA}
      />

    </div>
  );
}
