import React, { useState, useEffect, useMemo } from "react";
import AddressSearchInput from "./AddressSearchInput";
import { motion, AnimatePresence } from "motion/react";
import {
  ShieldCheck,
  Trash2,
  Search,
  Users,
  LogIn,
  Edit3,
  X,
  Save,
  Mail,
  User as UserIcon,
  Phone,
  Building2,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Activity,
  Calendar,
  Plus,
  MapPin,
  Tag,
  DollarSign,
  ExternalLink,
  Sparkles,
  Info,
  Lock,
  Unlock,
  Ticket,
  Route as RouteIcon,
  AlertTriangle,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  Pencil,
  CalendarPlus,
  Table as TableIcon,
  LayoutGrid,
  Check,
  RefreshCw,
  MoreVertical,
  Filter,
  CalendarDays,
  TrendingUp,
  UserCheck,
  GraduationCap,
  Moon,
  Sun,
  Megaphone,
  Receipt,
  Ban
} from "lucide-react";
import { User, Event } from "../types";
import {
  listarEventosPessoais,
  removerEventoPessoal,
  eventoPessoalPassou,
  type PersonalEvent,
} from "../lib/personalEventsService.ts";
import {
  fetchDeletedEvents,
  restoreDeletedEvent,
  purgeDeletedEvent,
  runRetentionRoutine,
  type DeletedEvent,
} from "../lib/deletedEventsService";
import EventSuggestionsTab from "./EventSuggestionsTab";
import ProfileChangesTab from "./ProfileChangesTab";
import SchoolProfileModal from "./SchoolProfileModal.tsx";
import AnnouncementsAdminTab from "./AnnouncementsAdminTab";
import SubscribersTab from "./SubscribersTab";
import FinanceTab from "./FinanceTab";
import EventCardMural from "./EventCardMural.tsx";
import { carregarEscolas } from "../lib/schoolProfilesService.ts";
import { listarConfirmados } from "../lib/rsvpService.ts";
import { classificarUsuariosParaPainel } from "../lib/accountAccessService.ts";
import type { CategoriaConta } from "../lib/accountAccess.ts";
import type { SchoolProfile } from "../lib/schoolsData.ts";
import {
  listarContasEscolares,
  criarContaEscolar,
  alternarStatusContaEscolar,
  definirVerificacaoContaEscolar,
  redefinirSenhaContaEscolar,
  removerContaEscolar,
  type SchoolAccount,
} from "../lib/schoolAccountsService.ts";
import { ARAUCARIA_SCHOOLS } from "../lib/schoolsData.ts";
import { formatLastActive, formatDateTimeBR } from "../lib/dateUtils";
import { calculateRealUserStats } from "../lib/userStats";
import EventAuthorizationsModal from "./EventAuthorizationsModal.tsx";
import {
  isChefeAdmin,
  isFuncionarioAdmin,
  getRoleBadgeLabel,
  getAdminRoleType
} from "../lib/permissions";
import { getEventYearOptions, validateEventDate } from "../lib/dateGuards.ts";
import {
  resolverAutoriaDoEvento,
  formatarCriadoEm,
  notaDaOrigem,
  type AutoriaDoEvento,
} from "../lib/autoriaEvento.ts";
import { fetchJsonApi } from "../lib/staticHosting.ts";

interface AdminPanelProps {
  usersList: User[];
  events?: Event[];
  onUpdateUser: (userId: number, updateData: any) => Promise<void>;
  onDeleteUser: (userId: number) => Promise<void>;
  onUnblockUser?: (userId: number) => Promise<void>;
  onPermanentDeleteUser?: (userId: number) => Promise<void>;
  onImpersonateUser?: (user: User) => void;
  onAddEvent?: (eventData: any) => Promise<void>;
  onUpdateEvent?: (eventId: number, eventData: Partial<Event>) => Promise<void>;
  onDeleteEvent?: (eventId: number) => Promise<void>;
  onSelectEvent?: (event: Event) => void;
  currentUser: User | null;
  onShowToast?: (message: string, type?: "error" | "warning" | "success" | "info") => void;
  /** Recarrega a agenda após restauração/expurgo de eventos. */
  onRefreshEvents?: () => void | Promise<void>;
  /** Tema atual, para o alternador dentro do painel. */
  theme?: "light" | "dark";
  /** Alterna claro/escuro. */
  onToggleTheme?: () => void;
  /**
   * Dados de evento pedidos pelo Assistente Elo (por voz ou chat).
   *
   * Chegam preenchidos e apenas AGUARDAM revisão humana. O painel joga esses
   * valores no formulário, o usuário confere e publica — o assistente não
   * grava nada sozinho.
   */
  preRascunho?: {
    title?: string;
    location?: string;
    day?: number;
    month?: number;
    year?: number;
    time?: string;
    requirements?: string;
    isPaid?: boolean;
    price?: string;
    website?: string;
  } | null;
  /** Avisa que o pré-rascunho foi aplicado, para não reaplicar a cada render. */
  onConsumirPreRascunho?: () => void;
  /** Contador que muda quando um compromisso pessoal é criado/removido. */
  recarregarPessoais?: number;
}

export default function AdminPanel({
  usersList,
  events = [],
  onUpdateUser,
  onDeleteUser,
  onUnblockUser,
  onPermanentDeleteUser,
  onImpersonateUser,
  onAddEvent,
  onUpdateEvent,
  onDeleteEvent,
  onSelectEvent,
  currentUser,
  onShowToast,
  onRefreshEvents,
  theme = "light",
  onToggleTheme,
  preRascunho,
  onConsumirPreRascunho,
  recarregarPessoais = 0,
}: AdminPanelProps) {
  const isChefe = isChefeAdmin(currentUser);
  const isFuncionario = isFuncionarioAdmin(currentUser);

  /**
   * Cidade mostrada no card do mural (rodada 26).
   *
   * O card antigo repetia `ev.location` (o endereço completo), o que quebrava
   * o layout com duas linhas. Aqui preferimos `city`; quando ela não existe,
   * tentamos o fim do endereço ("Rua X, 100 - Centro, Araucária/PR") e, em
   * último caso, a própria localização.
   */
  const cidadeDoEvento = (ev: Event): string => {
    if (ev.city) return ev.city;
    const partes = String(ev.location || "")
      .split(/[-,/]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const ultima = partes[partes.length - 1];
    return ultima || ev.location || "Local não informado";
  };

  /**
   * Quem organiza o evento.
   *
   * Prioriza o NOME da pessoa (quem criou / quem autorizou) sobre o papel
   * genérico. Antes o painel mostrava "Diretoria Escolar" para tudo, e o
   * administrador não conseguia dizer qual funcionário criou ou liberou o
   * evento — justamente a informação que ele precisa para cobrar alguém.
   */
  const organizadorDoEvento = (ev: Event): string => {
    const pessoa = ev.authorizedByName || ev.creatorName;
    if (pessoa) {
      const papel = ev.creatorRole ? ` · ${ev.creatorRole}` : "";
      return `${pessoa}${papel}`;
    }
    if (ev.schoolName) return ev.schoolName;
    if (ev.creatorRole) return `${ev.creatorRole}`;
    if (ev.schoolId) {
      const escola = ARAUCARIA_SCHOOLS.find((e) => e.id === ev.schoolId);
      if (escola) return escola.shortName;
    }
    return "Diretoria Regional";
  };
  /**
   * Autoria de um evento — QUEM adicionou, com qual conta e QUANDO.
   *
   * Rodada 57, pedido: *"para o administrador da hierarquia mais alta, em cada
   * evento adicionado, deve aparecer o nome e a conta de quem o adicionou e
   * quando adicionou, mas só para essa categoria da hierarquia, independente se
   * foi um adm mestre que adicionou"*.
   *
   * Por que não basta ler `creatorName`: os eventos criados antes da rodada 27
   * não têm esse texto gravado (no banco de produção, todos estão com
   * `creator_name` nulo). `resolverAutoriaDoEvento` cai para o nome de quem
   * autorizou, depois para o cadastro do `creator_id` — e devolve nulo, sem
   * inventar, quando não há nada. A resolução vive em `lib/autoriaEvento.ts`
   * para ser testável sem React.
   *
   * Esta função só é CHAMADA quando `isChefe` — Funcionário ADM não vê a
   * autoria de ninguém. O corte de acesso é na renderização, não aqui.
   */
  const autoriaDoEvento = (ev: Event): AutoriaDoEvento =>
    resolverAutoriaDoEvento(ev, usersList ?? []);

  const currentAdminRole = getAdminRoleType(currentUser);

  const notifyAdmin = (message: string, type: "error" | "warning" | "success" = "warning") => {
    if (onShowToast) {
      onShowToast(message, type);
    }
  };

  /**
   * Confirmações de presença por evento.
   *
   * Antes "confirmar presença" gravava só em `localStorage` do visitante: o
   * organizador não tinha ideia de quantas pessoas iriam. Aqui o ADM vê os
   * números reais, por evento.
   */
  const [confirmadosPorEvento, setConfirmadosPorEvento] = useState<Record<number, number>>({});

  const [activeTab, setActiveTab] = useState<
    "users" | "blocked" | "events" | "schools" | "suggestions" | "personal" |
    "profileChanges" | "comunicados" | "assinantes" | "financeiro"
  >("users");
  const [viewMode, setViewMode] = useState<"table" | "cards">(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      return "cards";
    }
    return "table";
  });
  /**
   * Visão do MURAL de eventos.
   *
   * Estado próprio (rodada 26): antes o mural reaproveitava o `viewMode` da
   * lista de usuários, então quem estava em "Tabela" no diretório via a agenda
   * em tabela e NUNCA chegava ao card escuro. Agora o mural abre sempre em
   * cartões — que é o design pedido — e o Chefe pode alternar para tabela.
   */
  const [eventViewMode, setEventViewMode] = useState<"table" | "cards">("cards");
  const [filterRole, setFilterRole] = useState<"all" | "aluno" | "funcionario" | "chefe" | "ativos" | "bloqueados">("all");
  /**
   * Filtro por TIPO DE CONTA (Estudantes / Pagantes / Sem assinatura).
   *
   * É classificação de exibição, não cargo: nada em `users` é alterado. Vem de
   * `classificarUsuariosParaPainel`, que só olha o domínio do e-mail e a
   * assinatura vigente em `user_subscriptions`.
   */
  const [filtroTipoConta, setFiltroTipoConta] = useState<"todos" | CategoriaConta>("todos");
  const [categoriaPorUsuario, setCategoriaPorUsuario] = useState<Record<number, CategoriaConta>>({});
  const [userToViewDetails, setUserToViewDetails] = useState<User | null>(null);
  /** Senha visível na ficha do usuário (admin decide revelar). */
  const [showUserPassword, setShowUserPassword] = useState(false);
  /** Confirmação visual do botão "copiar senha". */
  const [passwordCopied, setPasswordCopied] = useState(false);
  /** Nova senha digitada pelo Chefe Admin ao editar a ficha. */
  const [novaSenha, setNovaSenha] = useState("");
  /** Mostra o campo de edição de senha. */
  const [editandoSenha, setEditandoSenha] = useState(false);
  /** Salvando a nova senha. */
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [userForMobileActions, setUserForMobileActions] = useState<User | null>(null);

  /**
   * Ficha institucional aberta (rodada 26).
   * Guarda o SLUG porque as informações da escola vêm da lista `escolasPerfil`
   * (estático + edições do banco), e não da conta de acesso.
   */
  const [escolaPerfilSlug, setEscolaPerfilSlug] = useState<string | null>(null);
  /** Abre a ficha direto no formulário (botão "Editar"). */
  const [escolaPerfilEdicao, setEscolaPerfilEdicao] = useState(false);
  const [escolasPerfil, setEscolasPerfil] = useState<SchoolProfile[]>(ARAUCARIA_SCHOOLS);

  /** Escola do usuário no catálogo local (para obter o slug). */
  const escolaDoUsuario = useMemo(() => {
    const id = currentUser?.escolaId;
    if (!id) return null;
    return (escolasPerfil as any[]).find((e) => Number(e.id) === Number(id)) ?? null;
  }, [currentUser?.escolaId, escolasPerfil]);
  const [searchTerm, setSearchTerm] = useState("");
  const [eventSearchTerm, setEventSearchTerm] = useState("");
  const [viewingAuthEvent, setViewingAuthEvent] = useState<Event | null>(null);

  // Institutional Accounts State (Exclusive ADM Chefe)
  const [institutionalAccounts, setInstitutionalAccounts] = useState<SchoolAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  /** Erro de leitura das contas escolares (ex.: tabela ainda não criada). */
  const [erroContasEscolares, setErroContasEscolares] = useState<string | null>(null);
  const [showAddInstModal, setShowAddInstModal] = useState(false);
  const [accountToResetPassword, setAccountToResetPassword] = useState<any | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [newInstForm, setNewInstForm] = useState({
    escolaSlug: "julio-szymanski",
    identificador: "",
    password: "",
    email: "",
    responsavel: "",
    cargo: "Diretor(a)",
    telefone: ""
  });
  const [newInstErrors, setNewInstErrors] = useState<Record<string, string>>({});
  const [isCreatingInst, setIsCreatingInst] = useState(false);

  // Retenção e lista de eventos excluídos (3 dias após o término)
  const [eventViewFilter, setEventViewFilter] = useState<"active" | "excluded">("active");
  const [deletedEvents, setDeletedEvents] = useState<DeletedEvent[]>([]);
  const [loadingArchived, setLoadingArchived] = useState(false);
  const [isRestoringEvent, setIsRestoringEvent] = useState<number | null>(null);
  const [isPurgingEvent, setIsPurgingEvent] = useState<number | null>(null);
  const [isRunningRetention, setIsRunningRetention] = useState(false);

  const loadDeletedEvents = async () => {
    setLoadingArchived(true);
    try {
      const { events: excluidos, error } = await fetchDeletedEvents({ limit: 200 });
      if (error) {
        console.warn("Falha ao carregar eventos excluídos:", error);
      }
      setDeletedEvents(excluidos);
    } finally {
      setLoadingArchived(false);
    }
  };

  const handleRestoreEvent = async (deletedEventId: number) => {
    setIsRestoringEvent(deletedEventId);
    try {
      const { success, error } = await restoreDeletedEvent(deletedEventId);
      if (!success) throw new Error(error?.message || "Erro ao restaurar evento.");
      notifyAdmin("Evento restaurado e publicado novamente no app!", "success");
      await loadDeletedEvents();
      if (onRefreshEvents) onRefreshEvents();
    } catch (err: any) {
      notifyAdmin(err.message, "error");
    } finally {
      setIsRestoringEvent(null);
    }
  };

  const handlePurgeEvent = async (deletedEventId: number, title: string) => {
    if (!window.confirm(`Excluir definitivamente "${title}"? Esta ação não pode ser desfeita.`)) {
      return;
    }
    setIsPurgingEvent(deletedEventId);
    try {
      const { success, error } = await purgeDeletedEvent(deletedEventId);
      if (!success) throw new Error(error?.message || "Erro ao excluir definitivamente.");
      notifyAdmin("Evento removido definitivamente.", "success");
      await loadDeletedEvents();
    } catch (err: any) {
      notifyAdmin(err.message, "error");
    } finally {
      setIsPurgingEvent(null);
    }
  };

  const handleTriggerRetentionRoutine = async () => {
    setIsRunningRetention(true);
    try {
      const { success, total, message, error } = await runRetentionRoutine();
      if (!success) throw new Error(error?.message || "Falha na rotina de retenção.");
      notifyAdmin(
        message || `Rotina executada: ${total ?? 0} evento(s) movido(s) para excluídos.`,
        "success"
      );
      await loadDeletedEvents();
      if (onRefreshEvents) onRefreshEvents();
    } catch (err: any) {
      notifyAdmin(err.message, "error");
    } finally {
      setIsRunningRetention(false);
    }
  };

  // Role modification modal state
  const [userToChangeRole, setUserToChangeRole] = useState<User | null>(null);
  const [selectedRoleOption, setSelectedRoleOption] = useState<"chefe" | "funcionario" | "user">("user");
  const [isSavingRole, setIsSavingRole] = useState(false);

  // User edit modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFormData, setEditFormData] = useState({
    nome: "",
    email: "",
    cpf: "",
    role: "Aluno",
    phone: "",
    institution: "",
    isAdmin: false,
    ativo: true
  });
  const [isSavingUser, setIsSavingUser] = useState(false);

  // User block/unblock/delete modal states
  const [userToBlock, setUserToBlock] = useState<User | null>(null);
  const [isBlocking, setIsBlocking] = useState(false);
  const [userToUnblock, setUserToUnblock] = useState<User | null>(null);
  const [isUnblocking, setIsUnblocking] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [userToPermanentDelete, setUserToPermanentDelete] = useState<User | null>(null);
  const [isPermanentDeleting, setIsPermanentDeleting] = useState(false);

  // Event modal states
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [eventToDelete, setEventToDelete] = useState<Event | null>(null);
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [eventFilter, setEventFilter] = useState<"all" | "free" | "paid">("all");

  /**
   * Coordenadas resolvidas pela busca de endereço.
   *
   * Ficam fora de `eventFormData` porque não são digitadas pelo usuário: são o
   * resultado do geocoding. Sem elas, o evento entrava na base sem posição e o
   * mapa precisava chutar um ponto — daí os eventos aparecerem espalhados.
   */
  const [eventCoords, setEventCoords] = useState<{ lat: number; lng: number; city: string | null } | null>(null);
  /** Cidade detectada pela busca de endereço (para o filtro de localidade). */
  const [eventCity, setEventCity] = useState<string | null>(null);

  const [eventFormData, setEventFormData] = useState({
    title: "",
    location: "Escola Estadual Helena Wysocki - Pátio Principal",
    day: new Date().getDate(),
    month: new Date().getMonth(),
    year: new Date().getFullYear(),
    time: "14:00",
    isPaid: false,
    price: "",
    requirements: "Aberto para todos os alunos e comunidade escolar",
    website: "",
    image: "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600&auto=format&fit=crop"
  });

  /**
   * Aplica no formulário o que o Assistente Elo entendeu do pedido do usuário.
   *
   * Só preenche o que veio; o resto fica como estava. Depois de aplicar, avisa
   * o App para limpar o valor — senão o formulário seria reescrito a cada
   * re-render e o usuário não conseguiria editar.
   *
   * Nada é publicado aqui: o botão "Publicar Evento" continua sendo do usuário.
   */
  useEffect(() => {
    if (!preRascunho) return;

    setEventFormData((prev) => ({
      ...prev,
      ...(preRascunho.title ? { title: preRascunho.title } : {}),
      ...(preRascunho.location ? { location: preRascunho.location } : {}),
      ...(preRascunho.day !== undefined ? { day: preRascunho.day } : {}),
      ...(preRascunho.month !== undefined ? { month: preRascunho.month } : {}),
      ...(preRascunho.year !== undefined ? { year: preRascunho.year } : {}),
      ...(preRascunho.time ? { time: preRascunho.time } : {}),
      ...(preRascunho.requirements ? { requirements: preRascunho.requirements } : {}),
      ...(preRascunho.isPaid !== undefined ? { isPaid: preRascunho.isPaid } : {}),
      ...(preRascunho.price ? { price: preRascunho.price } : {}),
      ...(preRascunho.website ? { website: preRascunho.website } : {}),
    }));

    // Leva o usuário até a aba de eventos, onde o formulário vive.
    setActiveTab("events");

    onShowToast?.(
      "O Assistente Elo preencheu o formulário. Revise os dados e clique em Publicar Evento.",
      "info"
    );

    onConsumirPreRascunho?.();
  }, [preRascunho]);

  // Filtered lists
  const filteredUsers = usersList.filter((u) => {
    const term = searchTerm.trim().toLowerCase();
    const termDigits = searchTerm.replace(/\D/g, "");

    const matchesName = u.nome ? u.nome.toLowerCase().includes(term) : false;
    const matchesEmail = u.email ? u.email.toLowerCase().includes(term) : false;

    // Search by CPF (formatted with punctation or unformatted numbers).
    // Exclusivo do Chefe: caso contrário a busca funcionaria como oráculo para
    // descobrir o CPF de um aluno digitando números.
    let matchesCpf = false;
    if (isChefe && u.cpf) {
      const uCpfClean = u.cpf.toLowerCase();
      const uCpfDigits = u.cpf.replace(/\D/g, "");
      matchesCpf =
        uCpfClean.includes(term) ||
        (termDigits.length > 0 && uCpfDigits.includes(termDigits));
    }

    const matchesTerm =
      !term ||
      matchesName ||
      matchesEmail ||
      matchesCpf ||
      (u.role && u.role.toLowerCase().includes(term)) ||
      (u.institution && u.institution.toLowerCase().includes(term));
    if (!matchesTerm) return false;

    if (filterRole === "aluno") {
      return !isChefeAdmin(u) && !isFuncionarioAdmin(u);
    }
    if (filterRole === "funcionario") {
      return isFuncionarioAdmin(u);
    }
    if (filterRole === "chefe") {
      return isChefeAdmin(u);
    }
    if (filterRole === "ativos") {
      return u.ativo !== false;
    }
    if (filterRole === "bloqueados") {
      return u.ativo === false;
    }
    return true;
  }).filter((u) => {
    if (filtroTipoConta === "todos") return true;
    return categoriaPorUsuario[u.id] === filtroTipoConta;
  });

  /*
    Classifica a lista inteira para os contadores dos chips. Uma consulta só
    (não uma por usuário) e só quando a lista realmente muda.
  */
  React.useEffect(() => {
    if (!usersList || usersList.length === 0) return;
    let cancelado = false;
    void (async () => {
      const mapa = await classificarUsuariosParaPainel(
        usersList.map((u) => ({ id: u.id, email: u.email }))
      );
      if (!cancelado) setCategoriaPorUsuario(mapa);
    })();
    return () => {
      cancelado = true;
    };
  }, [usersList]);

  const activeUsers = filteredUsers.filter((u) => u.ativo !== false);
  const blockedUsers = filteredUsers.filter((u) => u.ativo === false);

  // KPIs do topo — calculados sobre a lista COMPLETA, não sobre o filtro de busca.
  /**
   * Eventos pessoais de TODOS os usuários — visão do painel.
   *
   * Carregados só quando a aba abre (ou quando o contador `recarregarPessoais`
   * muda, sinal de que alguém criou/removeu um compromisso no Feed).
   */
  const [pessoais, setPessoais] = useState<PersonalEvent[]>([]);
  const [carregandoPessoais, setCarregandoPessoais] = useState(false);
  const [buscaPessoal, setBuscaPessoal] = useState("");

  useEffect(() => {
    if (activeTab !== "personal") return;
    let cancelado = false;

    const carregar = async () => {
      setCarregandoPessoais(true);
      try {
        const lista = await listarEventosPessoais();
        if (!cancelado) setPessoais(lista);
      } finally {
        if (!cancelado) setCarregandoPessoais(false);
      }
    };

    void carregar();
    return () => {
      cancelado = true;
    };
  }, [activeTab, recarregarPessoais]);

  /** Filtro por dono, título ou cidade — a tabela pode ficar grande. */
  const pessoaisFiltrados = React.useMemo(() => {
    const termo = buscaPessoal.trim().toLowerCase();
    if (!termo) return pessoais;
    return pessoais.filter((p) => {
      const alvo = [p.title, p.ownerName, p.ownerEmail, p.city, p.location]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return alvo.includes(termo);
    });
  }, [pessoais, buscaPessoal]);

  const kpi = React.useMemo(() => {
    const total = usersList.length;
    const ativos = usersList.filter((u) => u.ativo !== false).length;
    const bloqueados = total - ativos;
    const alunos = usersList.filter((u) => (u.role || "") === "Aluno").length;
    const equipe = usersList.filter((u) =>
      ["Diretor", "Funcionário", "Professor", "Pedagogo(a)"].includes(u.role || "")
    ).length;
    return { total, ativos, bloqueados, alunos, equipe, eventos: events.length };
  }, [usersList, events.length]);

  const filteredEvents = events.filter((ev) => {
    const term = eventSearchTerm.toLowerCase();
    const matchesTerm =
      ev.title.toLowerCase().includes(term) ||
      ev.location.toLowerCase().includes(term) ||
      (ev.requirements && ev.requirements.toLowerCase().includes(term));
    if (!matchesTerm) return false;
    if (eventFilter === "free") return !ev.isPaid;
    if (eventFilter === "paid") return !!ev.isPaid;
    return true;
  });

  // ================= ACTION HANDLERS =================

  // Open Change Role Modal
  const handleOpenChangeRoleModal = (u: User) => {
    setUserToChangeRole(u);
    if (isChefeAdmin(u)) {
      setSelectedRoleOption("chefe");
    } else if (isFuncionarioAdmin(u)) {
      setSelectedRoleOption("funcionario");
    } else {
      setSelectedRoleOption("user");
    }
  };

  // Confirm Change Role
  const handleConfirmChangeRole = async () => {
    if (!userToChangeRole) return;
    const isTargetMe =
      currentUser?.id === userToChangeRole.id ||
      (currentUser?.email &&
        userToChangeRole.email &&
        currentUser.email.toLowerCase() === userToChangeRole.email.toLowerCase());

    if (isTargetMe && selectedRoleOption !== "chefe") {
      notifyAdmin("Você não pode rebaixar seu próprio acesso de Chefe Administrador.", "error");
      return;
    }

    try {
      setIsSavingRole(true);
      let payloadRole = "Aluno";
      let payloadIsAdmin = false;

      if (selectedRoleOption === "chefe") {
        payloadRole = "Diretor";
        payloadIsAdmin = true;
      } else if (selectedRoleOption === "funcionario") {
        payloadRole = "Funcionário";
        payloadIsAdmin = false;
      } else {
        payloadRole = "Aluno";
        payloadIsAdmin = false;
      }

      await onUpdateUser(userToChangeRole.id, {
        role: payloadRole,
        isAdmin: payloadIsAdmin,
        email: userToChangeRole.email,
        nome: userToChangeRole.nome,
        uid: userToChangeRole.uid,
        institution: userToChangeRole.institution,
        ativo: userToChangeRole.ativo !== false
      });
      setUserToChangeRole(null);
    } catch (err) {
      console.error("Falha ao atualizar permissões do usuário:", err);
    } finally {
      setIsSavingRole(false);
    }
  };

  // Open Edit Profile Modal
  const handleOpenEditModal = (u: User) => {
    setEditingUser(u);
    setEditFormData({
      nome: u.nome || "",
      email: u.email || "",
      cpf: u.cpf || "",
      role: u.role || "Aluno",
      phone: u.phone || "",
      institution: u.institution || "Escola estadual Helena Wysocki",
      isAdmin: !!u.isAdmin,
      ativo: u.ativo !== false
    });
  };

  // Save Edit Profile
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    try {
      setIsSavingUser(true);
      const payload: any = {
        nome: editFormData.nome.trim(),
        email: editFormData.email.trim().toLowerCase(),
        cpf: editFormData.cpf.trim(),
        role: editFormData.role,
        institution: editFormData.institution.trim(),
        phone: editFormData.phone.trim(),
        isAdmin: editFormData.isAdmin,
        ativo: editFormData.ativo
      };

      await onUpdateUser(editingUser.id, payload);
      setEditingUser(null);
    } catch (err) {
      console.warn("Falha ao salvar edição do usuário:", err);
    } finally {
      setIsSavingUser(false);
    }
  };

  // Block Account Handler
  const handleOpenBlockModal = (u: User) => {
    const isTargetMe =
      currentUser?.id === u.id ||
      (currentUser?.email &&
        u.email &&
        currentUser.email.toLowerCase() === u.email.toLowerCase());

    if (isTargetMe) {
      notifyAdmin("Você não pode bloquear sua própria conta ativa.", "error");
      return;
    }
    setUserToBlock(u);
  };

  const confirmBlockUser = async () => {
    if (!userToBlock) return;
    try {
      setIsBlocking(true);
      await onDeleteUser(userToBlock.id);
      setUserToBlock(null);
    } catch (err) {
      console.error("Falha ao bloquear conta do usuário:", err);
    } finally {
      setIsBlocking(false);
    }
  };

  // Unblock Account Handler
  const confirmUnblockUser = async () => {
    if (!userToUnblock || !onUnblockUser) return;
    try {
      setIsUnblocking(true);
      await onUnblockUser(userToUnblock.id);
      setUserToUnblock(null);
    } catch (err) {
      console.error("Falha ao desbloquear conta do usuário:", err);
    } finally {
      setIsUnblocking(false);
    }
  };

  // Delete User Handler (soft delete / suspend)
  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      setIsDeletingUser(true);
      await onDeleteUser(userToDelete.id);
      setUserToDelete(null);
    } catch (err) {
      console.error("Falha ao excluir usuário:", err);
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Permanent Delete User Handler (DB removal)
  const confirmPermanentDeleteUser = async () => {
    if (!userToPermanentDelete || !onPermanentDeleteUser) return;
    try {
      setIsPermanentDeleting(true);
      await onPermanentDeleteUser(userToPermanentDelete.id);
      setUserToPermanentDelete(null);
    } catch (err) {
      console.error("Falha ao excluir definitivamente o usuário:", err);
    } finally {
      setIsPermanentDeleting(false);
    }
  };

  // Event Handlers
  const handleOpenAddEventModal = () => {
    const today = new Date();
    setEventCoords(null);
    setEventCity(null);
    setEventFormData({
      title: "",
      location: "Escola Estadual Helena Wysocki - Pátio Principal",
      day: today.getDate(),
      month: today.getMonth(),
      year: today.getFullYear(),
      time: "14:00",
      isPaid: false,
      price: "",
      requirements: "Aberto para todos os alunos e comunidade escolar",
      website: "",
      image: "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600&auto=format&fit=crop"
    });
    setIsAddingEvent(true);
  };

  const handleOpenEditEventModal = (ev: Event) => {
    setEditingEvent(ev);
    setEventFormData({
      title: ev.title,
      location: ev.location,
      day: ev.day,
      month: ev.month,
      year: ev.year,
      time: ev.time || "14:00",
      isPaid: !!ev.isPaid,
      price: ev.price || "",
      requirements: ev.requirements || "",
      website: ev.website || "",
      image: ev.image || "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600&auto=format&fit=crop"
    });
  };

  const handleSaveNewEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddEvent) return;

    // O app só trabalha com datas de hoje em diante.
    const dateError = validateEventDate(
      Number(eventFormData.day),
      Number(eventFormData.month),
      Number(eventFormData.year)
    );
    if (dateError) {
      notifyAdmin(`Não foi possível salvar: ${dateError}`, "warning");
      return;
    }

    try {
      setIsSavingEvent(true);
      await onAddEvent({
        title: eventFormData.title.trim(),
        location: eventFormData.location.trim(),
        day: Number(eventFormData.day),
        month: Number(eventFormData.month),
        year: Number(eventFormData.year),
        time: eventFormData.time.trim() || "14:00",
        isPaid: Boolean(eventFormData.isPaid),
        price: eventFormData.isPaid ? eventFormData.price : null,
        requirements: eventFormData.requirements.trim(),
        website: eventFormData.website.trim() || null,
        image: eventFormData.image.trim(),
        // Coordenadas resolvidas pela busca de endereço: é o que faz o evento
        // aparecer no ponto certo do mapa em vez de num local aproximado.
        lat: eventCoords?.lat ?? null,
        lng: eventCoords?.lng ?? null,
        city: eventCity ?? eventCoords?.city ?? null,
      });
      setIsAddingEvent(false);
    } catch (err) {
      console.error("Erro ao criar novo evento:", err);
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleSaveEditEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent || !onUpdateEvent) return;

    const dateError = validateEventDate(
      Number(eventFormData.day),
      Number(eventFormData.month),
      Number(eventFormData.year)
    );
    if (dateError) {
      notifyAdmin(`Não foi possível salvar: ${dateError}`, "warning");
      return;
    }

    try {
      setIsSavingEvent(true);
      await onUpdateEvent(editingEvent.id, {
        title: eventFormData.title.trim(),
        location: eventFormData.location.trim(),
        day: Number(eventFormData.day),
        month: Number(eventFormData.month),
        year: Number(eventFormData.year),
        time: eventFormData.time.trim() || "14:00",
        isPaid: Boolean(eventFormData.isPaid),
        price: eventFormData.isPaid ? eventFormData.price : null,
        requirements: eventFormData.requirements.trim(),
        website: eventFormData.website.trim() || null,
        image: eventFormData.image.trim(),
        lat: eventCoords?.lat ?? editingEvent.lat ?? null,
        lng: eventCoords?.lng ?? editingEvent.lng ?? null,
        city: eventCity ?? editingEvent.city ?? null,
      });
      setEditingEvent(null);
    } catch (err) {
      console.error("Erro ao atualizar evento:", err);
    } finally {
      setIsSavingEvent(false);
    }
  };

  const confirmDeleteEvent = async () => {
    if (!eventToDelete || !onDeleteEvent) return;
    try {
      setIsDeletingEvent(true);
      await onDeleteEvent(eventToDelete.id);
      setEventToDelete(null);
    } catch (err) {
      console.error("Erro ao excluir evento:", err);
    } finally {
      setIsDeletingEvent(false);
    }
  };

  // Carrega a lista SEPARADA de contas escolares quando a aba abre.
  React.useEffect(() => {
    if (activeTab === "schools" && isChefe) {
      loadInstitutionalAccounts();
    }
  }, [activeTab, isChefe]);

  /**
   * Carrega as informações das escolas (rodada 26): base estática do TCC +
   * edições salvas em `school_profiles`. Se a leitura falhar, a lista estática
   * continua valendo — a ficha nunca fica vazia.
   */
  const recarregarPerfisEscolas = async () => {
    const { escolas } = await carregarEscolas();
    setEscolasPerfil(escolas);
  };

  // Carrega o total de confirmações quando a aba de eventos abre.
  React.useEffect(() => {
    if (activeTab !== "events") return;
    let cancelado = false;
    const carregar = async () => {
      const lista = events ?? [];
      const pares = await Promise.all(
        lista.slice(0, 60).map(async (ev) => {
          const { userIds } = await listarConfirmados(ev.id);
          return [ev.id, userIds.length] as const;
        })
      );
      if (cancelado) return;
      setConfirmadosPorEvento(Object.fromEntries(pares));
    };
    void carregar();
    return () => {
      cancelado = true;
    };
  }, [activeTab, events]);

  React.useEffect(() => {
    if (activeTab === "schools") void recarregarPerfisEscolas();
  }, [activeTab]);

  /** Slug da escola de uma conta (o banco guarda slug; a UI mostra o nome). */
  const slugDaConta = (acc: SchoolAccount): string => {
    if (acc.escolaSlug) return acc.escolaSlug;
    const porId = ARAUCARIA_SCHOOLS.find((e) => e.id === acc.escolaId);
    return porId?.slug || "";
  };

  /** Abre a ficha da escola (Ver perfil). */
  const handleAbrirPerfilEscola = (acc: SchoolAccount, editar = false) => {
    const slug = slugDaConta(acc);
    if (!slug) {
      onShowToast?.("Esta conta não está vinculada a uma escola do catálogo.", "warning");
      return;
    }
    setEscolaPerfilEdicao(editar && isChefe);
    setEscolaPerfilSlug(slug);
  };

  const escolaPerfilAberta = escolasPerfil.find((e) => e.slug === escolaPerfilSlug) || null;

  /**
   * Lê as contas escolares da tabela própria (`school_accounts`).
   *
   * Antes esta função chamava `/api/admin/institutional-accounts` e, no
   * GitHub Pages, caía num fallback que lia `users` com role "Escola" — o que
   * misturava a gestão escolar com o diretório de alunos e fazia a lista
   * aparecer dentro dos contadores de usuários. Agora há uma lista dedicada.
   */
  const loadInstitutionalAccounts = async () => {
    setLoadingAccounts(true);
    setErroContasEscolares(null);
    try {
      const { contas, error } = await listarContasEscolares();
      if (error) {
        setErroContasEscolares(error);
        setInstitutionalAccounts([]);
      } else {
        setInstitutionalAccounts(contas);
      }
    } catch (err: any) {
      setErroContasEscolares(err?.message || "Erro ao carregar as contas escolares.");
    } finally {
      setLoadingAccounts(false);
    }
  };

  /** Cria a conta escolar (lista separada; não grava mais em `users`). */
  const handleCreateInstitutionalAccount = async () => {
    setIsCreatingInst(true);
    setNewInstErrors({});
    try {
      const resultado = await criarContaEscolar({
        escolaSlug: newInstForm.escolaSlug,
        identificador: newInstForm.identificador,
        email: newInstForm.email,
        password: newInstForm.password,
        responsavel: newInstForm.responsavel,
        cargo: newInstForm.cargo,
        telefone: newInstForm.telefone,
      });

      if (!resultado.success) {
        if (resultado.fieldErrors) setNewInstErrors(resultado.fieldErrors);
        notifyAdmin(resultado.error || "Não foi possível criar a conta escolar.", "error");
        return;
      }

      notifyAdmin(
        "Conta escolar criada! A escola já pode acessar com este identificador ou e-mail e a senha definida.",
        "success"
      );

      setShowAddInstModal(false);
      setNewInstForm({
        escolaSlug: "julio-szymanski",
        identificador: "",
        password: "",
        email: "",
        responsavel: "",
        cargo: "Diretor(a)",
        telefone: "",
      });
      await loadInstitutionalAccounts();
    } catch (err: any) {
      notifyAdmin(err?.message || "Erro ao criar a conta escolar.", "error");
    } finally {
      setIsCreatingInst(false);
    }
  };

  /** Bloqueia / desbloqueia a conta escolar. */
  const handleToggleInstAccount = async (acc: SchoolAccount) => {
    const bloquear = acc.ativo;
    const { success, error } = await alternarStatusContaEscolar(acc.id, !bloquear);
    if (!success) {
      notifyAdmin(error || "Erro ao alterar o status da conta escolar.", "error");
      return;
    }
    notifyAdmin(
      bloquear
        ? "Conta escolar bloqueada. A escola não consegue mais entrar."
        : "Conta escolar desbloqueada.",
      "success"
    );
    await loadInstitutionalAccounts();
  };

  /** Marca como verificada (auditoria documental) ou revoga a verificação. */
  const handleVerifySchoolAccount = async (
    conta: SchoolAccount,
    novoStatus: "verified" | "revoked"
  ) => {
    const { success, error } = await definirVerificacaoContaEscolar(conta.id, novoStatus);
    if (!success) {
      notifyAdmin(error || "Erro ao alterar a verificação da conta escolar.", "error");
      return;
    }
    notifyAdmin(
      novoStatus === "verified" ? "Conta escolar verificada." : "Verificação revogada.",
      "success"
    );
    await loadInstitutionalAccounts();
  };

  /** Redefine a senha da conta escolar. */
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountToResetPassword || !newPasswordValue.trim()) return;
    setIsResettingPassword(true);
    try {
      const { success, error } = await redefinirSenhaContaEscolar(
        accountToResetPassword.id,
        newPasswordValue.trim()
      );
      if (!success) {
        notifyAdmin(error || "Falha ao redefinir a senha.", "error");
        return;
      }
      notifyAdmin("Senha da conta escolar redefinida com sucesso!", "success");
      setAccountToResetPassword(null);
      setNewPasswordValue("");
      await loadInstitutionalAccounts();
    } finally {
      setIsResettingPassword(false);
    }
  };

  /** Remove a conta escolar (ação explícita e confirmada). */
  const handleRemoverContaEscolar = async (conta: SchoolAccount) => {
    if (
      !window.confirm(
        `Remover definitivamente a conta escolar de ${conta.responsavel} (${conta.escolaNome})?\n\nA escola perde o acesso até que uma nova conta seja criada.`
      )
    ) {
      return;
    }
    const { success, error } = await removerContaEscolar(conta.id);
    if (!success) {
      notifyAdmin(error || "Erro ao remover a conta escolar.", "error");
      return;
    }
    notifyAdmin("Conta escolar removida.", "success");
    await loadInstitutionalAccounts();
  };

  const monthNames = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      /*
        Rolagem do painel (padrão aprovado nas rodadas 21/22).
        ---------------------------------------------------------------
        Este contêiner NÃO é scroller: quem rola é o documento. Ele apenas
        corta o excesso horizontal (`overflow-x: clip`), reserva espaço para
        a barra inferior e deixa o gesto vertical subir para a página. A
        rolagem horizontal fica restrita aos blocos `.admin-table-scroll`.
      */
      className="admin-page w-full flex flex-col overflow-x-clip pb-bottom-nav text-brand-text-light dark:text-brand-text-dark bg-brand-bg-light dark:bg-brand-bg-dark transition-colors"
    >
      {/*
        Cabeçalho NÃO é mais `sticky`.
        ---------------------------------------------------------------
        No celular ele somava ~240px (título + badge + subtítulo + 6 abas +
        KPIs + busca + alternador + filtros). Como é sticky, sobrava uma faixa
        mínima de conteúdo e a sensação era de que "só a tabela rola". Agora
        ele rola junto: a lista ocupa a tela inteira sob o dedo.
      */}
      <div className="shrink-0 border-b border-brand-primary/10 dark:border-white/10 bg-brand-bg-light dark:bg-brand-bg-dark transition-colors">
        <div className="w-full max-w-[110rem] mx-auto px-4 sm:px-6 py-3 sm:py-3.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap">
                <h1 className="text-base sm:text-xl font-display font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
                  <ShieldCheck className="text-brand-accent dark:text-brand-primary shrink-0" size={18} />
                  <span className="truncate">Painel de Controle</span>
                </h1>

                {/* Role Badge Indicator */}
                {isChefe ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/80">
                    <Crown size={11} className="text-amber-600 dark:text-amber-400" />
                    <span>Chefe ADM</span>
                  </span>
                ) : isFuncionario ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-700/80">
                    <ShieldCheck size={11} className="text-blue-600 dark:text-blue-400" />
                    <span>Funcionário ADM</span>
                  </span>
                ) : null}
              </div>

              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug truncate">
                {isChefe
                  ? "Contas, credenciais e eventos da rede de Araucária."
                  : "Consulta do diretório escolar e cadastro de eventos."}
              </p>
            </div>

            {/*
              Sem alternador de tema aqui, por decisão do usuário: o modo
              escuro fica em Configurações e na tela de introdução. O painel
              continua com todas as classes `dark:` — só não controla o tema.
            */}
            {/* Main Tabs (Ativos, Bloqueados, Eventos, Escolas) */}
            {/*
              No celular as 6 abas não cabem numa linha e ficavam todas
              espremidas ("design amontoado"). Agora a barra rola na horizontal
              (com snap), cada aba tem altura de toque confortável e o rótulo
              não quebra em duas linhas.
            */}
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-black/30 p-1 rounded-2xl border border-slate-200 dark:border-white/10 shrink-0 overflow-x-auto no-scrollbar scroll-x-snap max-w-full -mx-1 px-1 md:mx-0 md:px-1">
              <button
                type="button"
                onClick={() => setActiveTab("users")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "users"
                    ? "bg-white dark:bg-brand-card-dark text-brand-accent dark:text-brand-primary shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Users size={14} />
                <span>Ativos ({activeUsers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("blocked")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "blocked"
                    ? "bg-red-500 text-white shadow-xs font-bold"
                    : "text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20"
                }`}
              >
                <Lock size={14} />
                <span>Bloqueados ({blockedUsers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("events")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "events"
                    ? "bg-white dark:bg-brand-card-dark text-brand-accent dark:text-brand-primary shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Calendar size={14} />
                <span>Eventos ({events.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("suggestions")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "suggestions"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/20"
                }`}
              >
                <Sparkles size={14} />
                <span>Sugestões</span>
              </button>

              {/*
                Alterações de perfil (rodada 25): foto e telefone mudam na
                hora; nome/e-mail/CPF/nascimento/gênero/instituição/cargo
                precisam desta confirmação para valer.
              */}
              <button
                type="button"
                onClick={() => setActiveTab("profileChanges")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "profileChanges"
                    ? "bg-amber-500 text-white shadow-xs"
                    : "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                }`}
              >
                <UserCheck size={14} />
                <span>Alterações de perfil</span>
              </button>

              {/*
                Agenda pessoal: compromissos que cada usuário cadastrou na
                própria conta. Não são eventos da escola (não passam por
                aprovação nem expiram), mas a gestão precisa enxergar o uso.
              */}
              <button
                type="button"
                onClick={() => setActiveTab("personal")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === "personal"
                    ? "bg-emerald-800 text-white shadow-xs font-bold"
                    : "text-emerald-800 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                }`}
              >
                <CalendarPlus size={14} />
                <span>Agenda pessoal</span>
                {pessoais.length > 0 && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/15 dark:bg-white/15">
                    {pessoais.length}
                  </span>
                )}
              </button>

              {/*
                Comunicados: a direção publica o da própria escola; o
                proprietário publica o comunicado GLOBAL da rede, que aparece
                em todas as escolas.
              */}
              <button
                type="button"
                onClick={() => setActiveTab("comunicados")}
                className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTab === "comunicados"
                    ? "bg-slate-800 text-white shadow-xs font-bold"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                }`}
              >
                <Megaphone size={14} />
                <span>Comunicados</span>
              </button>

              {isChefe && (
                <button
                  type="button"
                  onClick={() => setActiveTab("assinantes")}
                  className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    activeTab === "assinantes"
                      ? "bg-indigo-600 text-white shadow-xs font-bold"
                      : "text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/20"
                  }`}
                >
                  <Users size={14} />
                  <span>Assinantes</span>
                </button>
              )}

              {isChefe && (
                <button
                  type="button"
                  onClick={() => setActiveTab("financeiro")}
                  className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    activeTab === "financeiro"
                      ? "bg-emerald-700 text-white shadow-xs font-bold"
                      : "text-emerald-800 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                  }`}
                >
                  <Receipt size={14} />
                  <span>Financeiro</span>
                </button>
              )}

              {isChefe && (
                <button
                  type="button"
                  onClick={() => setActiveTab("schools")}
                  className={`px-3 py-2 md:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    activeTab === "schools"
                      ? "bg-emerald-800 text-white shadow-xs font-bold"
                      : "text-emerald-800 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                  }`}
                >
                  <Building2 size={14} />
                  <span>Contas das Escolas</span>
                </button>
              )}
            </div>
          </div>

          {/*
            Faixa de KPIs — leitura rápida do estado da rede.
            No celular era `flex-wrap`: cinco pílulas ocupavam 2-3 linhas
            (~120px) e empurravam a lista para fora da tela. Agora é uma faixa
            única com rolagem horizontal e snap.
          */}
          {/*
            As abas de Comunicados, Assinantes e Financeiro trazem os próprios
            números. Manter aqui as pílulas de contas totais só empurrava o
            conteúdo para baixo e fazia parecer que a aba não tinha carregado.
          */}
          <div
            className={`mt-2.5 sm:mt-3 items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar scroll-x-snap -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap ${
              ["comunicados", "assinantes", "financeiro"].includes(activeTab) ? "hidden" : "flex"
            }`}
          >
            {[
              {
                label: "Contas totais",
                value: kpi.total,
                icon: <Users size={15} />,
                tone: "text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10",
              },
              {
                label: "Ativas",
                value: kpi.ativos,
                icon: <UserCheck size={15} />,
                tone: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50",
              },
              {
                label: "Bloqueadas",
                value: kpi.bloqueados,
                icon: <Lock size={15} />,
                tone: "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50",
              },
              {
                label: "Alunos",
                value: kpi.alunos,
                icon: <GraduationCap size={15} />,
                tone: "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50",
              },
              {
                label: "Eventos na agenda",
                value: kpi.eventos,
                icon: <CalendarDays size={15} />,
                tone: "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50",
              },
            ].map((card) => (
              <div
                key={card.label}
                className={`shrink-0 rounded-xl border pl-2 pr-2.5 sm:pl-2.5 sm:pr-3 py-1.5 flex items-center gap-1.5 sm:gap-2 ${card.tone} transition-colors`}
                title={card.label}
              >
                <div className="shrink-0 opacity-70">{card.icon}</div>
                <span className="text-[13px] sm:text-sm font-display font-bold leading-none tabular-nums">
                  {card.value}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70 whitespace-nowrap">
                  {card.label}
                </span>
              </div>
            ))}
          </div>

          {/* Search & Secondary Action Bar */}
          {activeTab === "users" || activeTab === "blocked" ? (
            <>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-2.5">
                <div className="relative flex-1 w-full">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={
                      isChefe
                        ? activeTab === "blocked"
                          ? "Buscar contas bloqueadas por nome, e-mail ou CPF..."
                          : "Buscar usuários em tempo real por nome, e-mail ou CPF..."
                        : "Buscar usuários por nome, e-mail funcional, função ou instituição..."
                    }
                    className="w-full h-10 pl-10 pr-10 text-xs bg-white dark:bg-brand-card-dark border border-brand-primary/20 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent text-brand-text-light dark:text-brand-text-dark placeholder-slate-400 shadow-2xs transition-all"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full transition-colors cursor-pointer"
                      title="Limpar busca"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* View Switcher (Table vs Cards) — no mobile fica em linha
                    própria e com os dois botões dividindo a largura, em vez de
                    encostados no canto. */}
                <div className="flex items-center gap-1 bg-white dark:bg-brand-card-dark p-1 rounded-xl border border-brand-primary/20 dark:border-white/10 shadow-2xs shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={`flex-1 sm:flex-none justify-center px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      viewMode === "table"
                        ? "bg-brand-primary/20 dark:bg-brand-primary/30 text-brand-accent dark:text-brand-primary font-bold shadow-2xs"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                    }`}
                    title="Visualizar em Formato de Tabela"
                  >
                    <TableIcon size={14} />
                    <span>Tabela</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode("cards")}
                    className={`flex-1 sm:flex-none justify-center px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      viewMode === "cards"
                        ? "bg-brand-primary/20 dark:bg-brand-primary/30 text-brand-accent dark:text-brand-primary font-bold shadow-2xs"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                    }`}
                    title="Visualizar em Formato de Cartões"
                  >
                    <LayoutGrid size={14} />
                    <span>Cartões</span>
                  </button>
                </div>
              </div>

              {/* Real-time search status banner */}
              {searchTerm.trim() && (
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1 pt-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>
                      Buscando por: <strong className="text-slate-800 dark:text-white font-mono">"{searchTerm}"</strong>
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-brand-primary/20 text-brand-accent dark:text-brand-primary">
                      {activeTab === "blocked" ? blockedUsers.length : activeUsers.length} resultado(s)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="text-xs text-brand-accent dark:text-brand-primary hover:underline font-medium cursor-pointer"
                  >
                    Limpar busca
                  </button>
                </div>
              )}

              {/* Filtros rápidos — faixa alinhada com a barra de busca */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-x-snap py-1.5 px-2 mt-2 rounded-xl bg-white/60 dark:bg-brand-card-dark/60 border border-slate-200/80 dark:border-white/10 w-full text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0 pl-1 pr-1.5 flex items-center gap-1 border-r border-slate-200 dark:border-white/10">
                  <Filter size={11} /> Filtros
                </span>
                {[
                  { id: "all", label: "Todos", count: usersList.length },
                  { id: "aluno", label: "Alunos", count: usersList.filter((u) => !isChefeAdmin(u) && !isFuncionarioAdmin(u)).length },
                  { id: "funcionario", label: "Funcionários ADM", count: usersList.filter((u) => isFuncionarioAdmin(u)).length },
                  { id: "chefe", label: "Chefes ADM", count: usersList.filter((u) => isChefeAdmin(u)).length },
                  { id: "ativos", label: "Ativos", count: usersList.filter((u) => u.ativo !== false).length },
                  { id: "bloqueados", label: "Bloqueados", count: usersList.filter((u) => u.ativo === false).length },
                ].map((chip) => {
                  const isSelected = filterRole === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        setFilterRole(chip.id as any);
                        if (chip.id === "bloqueados") {
                          setActiveTab("blocked");
                        } else if (activeTab === "blocked" && chip.id !== "bloqueados") {
                          setActiveTab("users");
                        }
                      }}
                      className={`px-3 py-2 sm:py-1.5 rounded-full shrink-0 font-medium transition-colors text-xs flex items-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? "bg-brand-accent dark:bg-brand-primary text-white dark:text-slate-900 font-bold shadow-2xs"
                          : "bg-white dark:bg-brand-card-dark text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          isSelected ? "bg-black/20 text-white dark:text-slate-900" : "bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/*
                Segunda faixa: TIPO DE CONTA.
                Separada da faixa de cima de propósito — aquela responde "qual é
                o cargo", esta responde "como essa pessoa acessa o app". Misturar
                as duas faria "Alunos" (cargo) parecer o mesmo que "Estudantes"
                (domínio institucional), e não são.
              */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-x-snap py-1.5 px-2 mt-1.5 rounded-xl bg-white/60 dark:bg-brand-card-dark/60 border border-slate-200/80 dark:border-white/10 w-full text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0 pl-1 pr-1.5 flex items-center gap-1 border-r border-slate-200 dark:border-white/10">
                  <Users size={11} /> Tipo de conta
                </span>
                {[
                  { id: "todos", label: "Todos", count: usersList.length },
                  {
                    id: "estudante",
                    label: "Estudantes",
                    // Só e-mail institucional — mesma regra do acesso.
                    count: usersList.filter((u) => categoriaPorUsuario[u.id] === "estudante").length,
                  },
                  {
                    id: "pagante",
                    label: "Pagantes",
                    // Só conta pessoal COM assinatura vigente confirmada.
                    count: usersList.filter((u) => categoriaPorUsuario[u.id] === "pagante").length,
                  },
                  {
                    id: "sem_assinatura",
                    label: "Sem assinatura",
                    count: usersList.filter((u) => categoriaPorUsuario[u.id] === "sem_assinatura").length,
                  },
                ].map((chip) => {
                  const isSelected = filtroTipoConta === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFiltroTipoConta(chip.id as any)}
                      className={`px-3 py-2 sm:py-1.5 rounded-full shrink-0 font-medium transition-colors text-xs flex items-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? "bg-brand-primary text-white font-bold shadow-2xs"
                          : "bg-white dark:bg-brand-card-dark text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          isSelected ? "bg-black/20 text-white" : "bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : activeTab === "events" ? (
            <div className="flex flex-col sm:flex-row items-center gap-3 mt-4">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  value={eventSearchTerm}
                  onChange={(e) => setEventSearchTerm(e.target.value)}
                  placeholder="Pesquisar eventos por título, local ou detalhes..."
                  className="w-full h-10 pl-10 pr-4 text-xs bg-white dark:bg-brand-card-dark border border-brand-primary/20 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent text-brand-text-light dark:text-brand-text-dark placeholder-slate-400 shadow-2xs"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <select
                  value={eventFilter}
                  onChange={(e: any) => setEventFilter(e.target.value)}
                  className="h-10 px-3 text-xs bg-white dark:bg-brand-card-dark border border-brand-primary/20 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-accent text-brand-text-light dark:text-brand-text-dark"
                >
                  <option value="all">Todos os Eventos</option>
                  <option value="free">Apenas Gratuitos</option>
                  <option value="paid">Apenas Pagos</option>
                </select>

                <button
                  type="button"
                  onClick={handleOpenAddEventModal}
                  className="h-10 px-4 bg-brand-accent hover:bg-brand-accent/90 dark:bg-brand-primary dark:text-slate-900 text-white rounded-xl text-xs font-semibold flex items-center gap-2 hover-only-scale transition-all shadow-xs cursor-pointer shrink-0"
                >
                  <Plus size={16} />
                  <span>Cadastrar Novo Evento</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Main Content Area — largura ampla para o painel respirar.
          Em telas grandes os cards e tabelas ocupam o espaço disponível em vez
          de ficarem espremidos em 1152px. Em telas pequenas o excesso
          horizontal é cortado com `overflow-x-clip` na raiz e a rolagem
          lateral fica só nos blocos `.admin-table-scroll`. */}
      <div className="w-full max-w-[110rem] mx-auto p-3 sm:p-6 flex flex-col gap-3.5 sm:gap-4 shrink-0">
        {/* ================= ACTIVE USERS TAB ================= */}
        {activeTab === "users" && (
          <>
            {/* Info notice banner */}
            <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 p-3.5 sm:p-4 rounded-2xl flex items-start gap-2.5 sm:gap-3 shadow-2xs">
              <CheckCircle2 className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" size={18} />
              <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <p className="font-semibold">Diretório Geral de Usuários do eloEscola:</p>
                <p className="text-[11px] opacity-90 mt-0.5">
                  {isChefe
                    ? "Como Chefe Administrador, você possui permissão total para alterar permissões, editar dados cadastrais, consultar dados pessoais, suspender ou excluir contas."
                    : "Como Funcionário Administrador, você tem acesso apenas aos dados institucionais (nome, e-mail funcional, função e status). Dados pessoais e a gestão de contas são exclusivos do Chefe Administrador. Você pode cadastrar eventos e sugestões de eventos."}
                </p>
              </div>
            </div>

            {activeUsers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400 bg-white dark:bg-brand-card-dark rounded-3xl border border-dashed border-slate-300 dark:border-white/10 p-8">
                <Users size={40} className="text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {searchTerm.trim()
                    ? `Nenhum usuário encontrado para "${searchTerm}"`
                    : "Nenhum usuário ativo encontrado."}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  {searchTerm.trim()
                    ? isChefe
                      ? "Verifique se o nome, e-mail ou CPF digitado está correto."
                      : "Verifique se o nome, e-mail ou instituição digitado está correto."
                    : "Verifique o termo digitado na barra de pesquisa ou os filtros acima."}
                </p>
                {searchTerm.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="mt-3.5 px-4 py-1.5 rounded-xl bg-brand-primary/20 hover:bg-brand-primary/30 text-brand-accent dark:text-brand-primary text-xs font-semibold transition-all cursor-pointer"
                  >
                    Limpar pesquisa
                  </button>
                )}
              </div>
            ) : viewMode === "table" ? (
              /* ================= TABLE VIEW ================= */
              <div className="bg-white dark:bg-brand-card-dark rounded-2xl border border-brand-primary/20 dark:border-white/10 shadow-sm overflow-hidden transition-colors">
                <div className="admin-table-scroll">
                  <table className="admin-table text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 shadow-2xs">
                      <tr className="border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 font-semibold select-none">
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900">Nome & Identificação</th>
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900">E-mail</th>
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900">Tipo / Permissão</th>
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900 text-center">Status</th>
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900">Última Atividade</th>
                        <th className="py-3.5 px-4 bg-slate-100 dark:bg-slate-900 text-right">
                          {isChefe ? "Ações Administrativas" : "Permissão"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {activeUsers.map((u) => {
                        const isMe =
                          currentUser?.id === u.id ||
                          (currentUser?.email &&
                            u.email &&
                            currentUser.email.toLowerCase() === u.email.toLowerCase());
                        const activityDate = u.lastActiveAt || u.updatedAt || u.createdAt;
                        const activity = formatLastActive(activityDate);
                        const formattedDateStr = formatDateTimeBR(activityDate);
                        const userIsChefe = isChefeAdmin(u);
                        const userIsFuncionario = isFuncionarioAdmin(u);

                        return (
                          <tr
                            key={u.id}
                            className={`hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors ${
                              isMe ? "bg-brand-primary/5 dark:bg-brand-primary/10" : ""
                            }`}
                          >
                            {/* Nome */}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[180px]">
                                <div className="w-9 h-9 rounded-full bg-brand-primary/20 text-brand-accent dark:text-brand-primary flex items-center justify-center font-bold text-xs uppercase shrink-0 select-none overflow-hidden border border-brand-primary/30">
                                  {u.foto_perfil ? (
                                    <img
                                      src={u.foto_perfil}
                                      alt={u.nome}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    (u.nome || u.email || "U").slice(0, 1)
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                                      {u.nome || "Usuário Escolar"}
                                    </span>
                                    {isMe && (
                                      <span className="text-[10px] bg-brand-primary/30 text-brand-accent dark:text-brand-primary px-1.5 py-0.2 rounded font-bold">
                                        Você
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-400 flex-wrap">
                                    <span className="truncate">
                                      {u.institution || "C.E. Helena Wysocki"}
                                    </span>
                                    {isChefe && u.cpf && (
                                      <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/10 px-1.5 py-0.2 rounded border border-slate-200/80 dark:border-white/10">
                                        CPF: {u.cpf}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* E-mail */}
                            <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 min-w-[180px]">
                              {u.email}
                            </td>

                            {/* Tipo / Permissão */}
                            <td className="py-3 px-4 min-w-[160px]">
                              {userIsChefe ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/80 shadow-2xs">
                                  <Crown size={12} className="text-amber-600 dark:text-amber-400" />
                                  <span>Chefe Administrador</span>
                                </span>
                              ) : userIsFuncionario ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 shadow-2xs">
                                  <ShieldCheck size={12} className="text-blue-600 dark:text-blue-400" />
                                  <span>Funcionário Administrador</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  <UserIcon size={12} className="text-slate-400" />
                                  <span>{u.role || "Aluno / Usuário"}</span>
                                </span>
                              )}
                            </td>

                            {/* Status */}
                            <td className="py-3 px-4 text-center min-w-[100px]">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span>Ativo</span>
                              </span>
                            </td>

                            {/* Última Atividade */}
                            <td className="py-3 px-4 min-w-[160px]">
                              <div className="flex flex-col text-[11px]">
                                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                                  <Clock size={11} className="text-slate-400" />
                                  <span>{activity.text}</span>
                                </span>
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                                  {formattedDateStr}
                                </span>
                              </div>
                            </td>

                            {/* Ações */}
                            <td className="py-3 px-4 text-right min-w-[180px]">
                              {isChefe ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  {/* Alterar Permissão */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenChangeRoleModal(u)}
                                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 text-[11px] font-semibold border border-amber-200 dark:border-amber-800/60 transition-colors flex items-center gap-1 cursor-pointer"
                                    title="Alterar permissão entre Chefe, Funcionário ou Aluno"
                                  >
                                    <Crown size={12} />
                                    <span>Permissão</span>
                                  </button>

                                  {/* Editar Dados */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(u)}
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] transition-colors cursor-pointer"
                                    title="Editar dados cadastrais"
                                  >
                                    <Edit3 size={13} />
                                  </button>

                                  {/* Bloquear Conta */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenBlockModal(u)}
                                    disabled={isMe}
                                    className="p-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 disabled:opacity-30 transition-colors cursor-pointer"
                                    title={isMe ? "Você não pode bloquear sua própria conta" : "Bloquear acesso desta conta"}
                                  >
                                    <Lock size={13} />
                                  </button>

                                  {/* Excluir Conta */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isMe) {
                                        notifyAdmin("Você não pode excluir sua própria conta ativa.", "error");
                                        return;
                                      }
                                      setUserToDelete(u);
                                    }}
                                    disabled={isMe}
                                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 disabled:opacity-30 transition-colors cursor-pointer"
                                    title={isMe ? "Você não pode excluir sua própria conta" : "Excluir conta escolar"}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                                  <Eye size={13} />
                                  <span>Somente leitura</span>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* ================= CARDS VIEW ================= */
              /* Sem max-h: o único scroll é o do painel (evita scroll duplo). */
              <div className="pb-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {activeUsers.map((u) => {
                  const isMe =
                    currentUser?.id === u.id ||
                    (currentUser?.email &&
                      u.email &&
                      currentUser.email.toLowerCase() === u.email.toLowerCase());
                  const activityDate = u.lastActiveAt || u.updatedAt || u.createdAt;
                  const activity = formatLastActive(activityDate);
                  const formattedDateStr = formatDateTimeBR(activityDate);
                  const uStats = calculateRealUserStats(u.id, events);
                  const userIsChefe = isChefeAdmin(u);
                  const userIsFuncionario = isFuncionarioAdmin(u);

                  return (
                    <div
                      key={u.id}
                      className={`group bg-white dark:bg-brand-card-dark rounded-2xl border shadow-xs hover:shadow-md transition-all flex flex-col gap-3 relative overflow-hidden ${
                        u.ativo === false
                          ? "border-rose-200 dark:border-rose-900/50"
                          : "border-slate-200 dark:border-white/10 hover:border-emerald-300 dark:hover:border-emerald-800/60"
                      }`}
                    >
                      {/* Cor de destaque: você (verde) ou bloqueado (vermelho) */}
                      <div
                        className={`h-1 w-full shrink-0 ${
                          isMe
                            ? "bg-brand-accent dark:bg-brand-primary"
                            : u.ativo === false
                              ? "bg-rose-400"
                              : "bg-transparent"
                        }`}
                      />

                      <div className="px-3.5 sm:px-4 pb-3.5 sm:pb-4 flex flex-col gap-2.5 sm:gap-3">
                      {/* Header: 👤 Nome & E-mail */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-brand-primary/15 text-brand-accent dark:text-brand-primary flex items-center justify-center font-bold text-sm uppercase shrink-0 select-none overflow-hidden border border-brand-primary/25">
                            {u.foto_perfil ? (
                              <img
                                src={u.foto_perfil}
                                alt={u.nome}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              (u.nome || u.email || "U").slice(0, 1)
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate min-w-0">
                                {u.nome || "Usuário Escolar"}
                              </h4>
                              {isMe && (
                                <span className="text-[10px] bg-brand-primary/20 text-brand-accent dark:text-brand-primary px-1.5 py-0.5 rounded-md font-bold">
                                  Você
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono block truncate mt-0.5">
                              {u.email}
                            </span>
                            {isChefe && u.cpf && (
                              <span className="inline-block text-[10px] font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 rounded border border-slate-200/80 dark:border-white/10 mt-1">
                                CPF: {u.cpf}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Middle: Tipo / Cargo & Status */}
                      <div className="space-y-2 py-2 border-y border-slate-100 dark:border-white/5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400 text-[11px] font-medium">Cargo:</span>
                          {userIsChefe ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/40">
                              <Crown size={12} /> Chefe ADM
                            </span>
                          ) : userIsFuncionario ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/50">
                              <ShieldCheck size={12} /> Funcionário ADM
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/5">
                              <UserIcon size={12} className="text-slate-400" />
                              {u.role || "Aluno"}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="shrink-0 text-slate-500 dark:text-slate-400 text-[11px] font-medium">Status:</span>
                          <div className="flex items-center gap-1.5">
                            <span className="relative flex h-2 w-2">
                              {activity.isOnline && (
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              )}
                              <span className={`relative inline-flex rounded-full h-2 w-2 ${u.ativo === false ? "bg-rose-500" : "bg-emerald-500"}`} />
                            </span>
                            <span className={`text-xs font-bold ${u.ativo === false ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                              {u.ativo === false ? "Bloqueado" : activity.isOnline ? "Online" : "Ativo"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Stats Badges — faixa única; antes quebravam em duas
                          linhas em telas de 360px e empurravam os botões. */}
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 pt-0.5 overflow-x-auto no-scrollbar">
                        <span className="shrink-0 bg-slate-100 dark:bg-black/30 px-2 py-0.5 rounded-md font-mono flex items-center gap-1 whitespace-nowrap">
                          <Ticket size={11} className="text-blue-500" />
                          <span>{uStats.participatedEventsCount} inscr.</span>
                        </span>
                        <span className="shrink-0 bg-slate-100 dark:bg-black/30 px-2 py-0.5 rounded-md font-mono flex items-center gap-1 whitespace-nowrap">
                          <RouteIcon size={11} className="text-emerald-500" />
                          <span>{uStats.routesCalculatedCount} rotas</span>
                        </span>
                        <span className="shrink-0 bg-slate-100 dark:bg-black/30 px-2 py-0.5 rounded-md font-mono flex items-center gap-1 whitespace-nowrap">
                          <Calendar size={11} className="text-purple-500" />
                          <span>{uStats.createdEventsCount} criados</span>
                        </span>
                      </div>

                      {/* Action buttons: [Visualizar] [Ações] — exclusivos do Chefe Admin */}
                      {isChefe ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { setUserToViewDetails(u); setShowUserPassword(false); setPasswordCopied(false); }}
                            className="flex-1 h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer hover-only-scale border border-slate-200 dark:border-white/10 bg-slate-50 hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200"
                            title="Visualizar ficha completa (dados pessoais)"
                          >
                            <Eye size={14} />
                            <span>Visualizar</span>
                          </button>

                          {/* [Ações] Only for Chefe Admin */}
                          <button
                            type="button"
                            onClick={() => setUserForMobileActions(u)}
                            className="flex-1 h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer hover-only-scale bg-brand-primary/20 hover:bg-brand-primary/30 text-brand-accent dark:text-brand-primary border border-brand-primary/30 shadow-2xs"
                            title="Opções de edição, permissões e bloqueio"
                          >
                            <MoreVertical size={14} />
                            <span>Ações</span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 italic text-center py-2">
                          Dados pessoais restritos ao Chefe Administrador
                        </div>
                      )}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </>
        )}

        {/* ================= BLOCKED USERS TAB ================= */}
        {activeTab === "blocked" && (
          <>
            <div className="bg-red-50/80 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 p-4 rounded-2xl flex items-start gap-3 shadow-xs">
              <ShieldAlert className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" size={18} />
              <div className="text-xs text-red-900 dark:text-red-200 leading-relaxed">
                <p className="font-semibold">Gerenciamento de Contas Bloqueadas & Suspensas:</p>
                <p className="text-[11px] opacity-90 mt-0.5">
                  Estas contas estão impedidas de autenticar no portal escolar.{" "}
                  {isChefe
                    ? "Você pode restabelecer o acesso imediatamente com 1 clique ou excluir permanentemente o registro do banco de dados."
                    : "Somente o Chefe Administrador possui permissão para desbloquear ou excluir contas."}
                </p>
              </div>
            </div>

            {blockedUsers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400 bg-white dark:bg-brand-card-dark rounded-3xl border border-dashed border-slate-300 dark:border-white/10 p-8">
                <Unlock size={44} className="text-emerald-500 mb-2 opacity-80" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {searchTerm.trim()
                    ? `Nenhuma conta bloqueada encontrada para "${searchTerm}"`
                    : "Nenhuma conta bloqueada no momento!"}
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  {searchTerm.trim()
                    ? isChefe
                      ? "Tente pesquisar por outro nome, e-mail ou CPF."
                      : "Tente pesquisar por outro nome, e-mail ou instituição."
                    : "Todos os usuários cadastrados estão com acesso regular às funcionalidades do portal escolar."}
                </p>
                {searchTerm.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="mt-3.5 px-4 py-1.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/15 transition-all cursor-pointer"
                  >
                    Limpar pesquisa
                  </button>
                )}
              </div>
            ) : viewMode === "table" ? (
              /* Blocked users Table */
              <div className="bg-white dark:bg-brand-card-dark rounded-2xl border border-red-200 dark:border-red-900/40 shadow-sm overflow-hidden transition-colors">
                <div className="admin-table-scroll">
                  <table className="admin-table text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-red-100 dark:bg-red-950/90 shadow-2xs">
                      <tr className="border-b border-red-200 dark:border-red-900/40 text-red-900 dark:text-red-200 font-semibold select-none">
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90">Nome & Identificação</th>
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90">E-mail</th>
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90">Função Original</th>
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90 text-center">Status</th>
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90">Último Acesso</th>
                        <th className="py-3.5 px-4 bg-red-100 dark:bg-red-950/90 text-right">
                          {isChefe ? "Ações de Desbloqueio" : "Permissão"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {blockedUsers.map((u) => {
                        const activityDate = u.lastActiveAt || u.updatedAt || u.createdAt;
                        const formattedDateStr = formatDateTimeBR(activityDate);

                        return (
                          <tr
                            key={u.id}
                            className="hover:bg-red-50/30 dark:hover:bg-red-950/20 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center font-bold text-xs uppercase shrink-0 border border-red-200 dark:border-red-850">
                                  <Lock size={14} />
                                </div>
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900 dark:text-white block truncate">
                                    {u.nome || "Usuário Bloqueado"}
                                  </span>
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 flex-wrap">
                                    <span className="truncate">
                                      {u.institution || "C.E. Helena Wysocki"}
                                    </span>
                                    {isChefe && u.cpf && (
                                      <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300 bg-red-100/60 dark:bg-white/10 px-1.5 py-0.2 rounded border border-red-200/60 dark:border-white/10">
                                        CPF: {u.cpf}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {u.email}
                            </td>

                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                              {u.role || "Aluno"}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
                                <Lock size={10} /> Bloqueado
                              </span>
                            </td>

                            <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                              {formattedDateStr}
                            </td>

                            <td className="py-3 px-4 text-right">
                              {isChefe ? (
                                <div className="flex items-center justify-end gap-2">
                                  {onUnblockUser && (
                                    <button
                                      type="button"
                                      onClick={() => setUserToUnblock(u)}
                                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                                    >
                                      <Unlock size={12} />
                                      <span>Desbloquear</span>
                                    </button>
                                  )}

                                  {onPermanentDeleteUser && (
                                    <button
                                      type="button"
                                      onClick={() => setUserToPermanentDelete(u)}
                                      className="p-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-300 rounded-lg text-[11px] transition-all cursor-pointer border border-red-200 dark:border-red-800"
                                      title="Excluir Definitivamente do Banco"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                                  Somente leitura
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* Blocked Users Cards */
              /* Sem max-h: o único scroll é o do painel (evita scroll duplo). */
              <div className="pb-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {blockedUsers.map((u) => {
                  const activityDate = u.lastActiveAt || u.updatedAt || u.createdAt;
                  const formattedDateStr = formatDateTimeBR(activityDate);

                  return (
                    <div
                      key={u.id}
                      className="bg-white dark:bg-brand-card-dark rounded-2xl border-2 border-red-200 dark:border-red-900/50 shadow-xs hover:shadow-md transition-all flex flex-col relative overflow-hidden"
                    >
                      <div className="h-1 w-full shrink-0 bg-red-500" />

                      <div className="px-4 pb-4 flex flex-col gap-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center font-bold text-sm uppercase shrink-0 border border-red-200 dark:border-red-800">
                            <Lock size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                                {u.nome || "Usuário Bloqueado"}
                              </h4>
                              <span className="text-[10px] bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 px-2 py-0.5 rounded font-bold border border-red-200 dark:border-red-800">
                                Bloqueado
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono block truncate mt-0.5">
                              {u.email}
                            </span>
                            {isChefe && u.cpf && (
                              <span className="inline-block text-[10px] font-mono text-red-700 dark:text-red-300 bg-red-100/60 dark:bg-white/10 px-1.5 py-0.5 rounded border border-red-200/60 dark:border-white/10 mt-1">
                                CPF: {u.cpf}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-100 dark:border-white/10 text-xs flex flex-col gap-1">
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-slate-500">Função:</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {u.role || "Aluno"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-slate-500">Instituição:</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[150px]">
                            {u.institution || "Escola Helena Wysocki"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-[11px] pt-1 border-t border-slate-200/50 dark:border-white/10">
                          <span className="text-slate-500">Último Acesso:</span>
                          <span className="font-mono text-slate-600 dark:text-slate-400">
                            {formattedDateStr}
                          </span>
                        </div>
                      </div>

                      {/* Action Buttons for Blocked Accounts */}
                      {isChefe ? (
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                          {onUnblockUser && (
                            <button
                              type="button"
                              onClick={() => setUserToUnblock(u)}
                              className="flex-1 h-9 bg-emerald-600 hover:bg-emerald-700 hover-only-scale text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
                            >
                              <Unlock size={14} />
                              <span>Desbloquear</span>
                            </button>
                          )}

                          {onPermanentDeleteUser && (
                            <button
                              type="button"
                              onClick={() => setUserToPermanentDelete(u)}
                              className="h-9 px-3 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-red-200 dark:border-red-800"
                              title="Excluir Definitivamente do Banco de Dados"
                            >
                              <Trash2 size={14} />
                              <span>Excluir</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="text-center text-[11px] text-slate-400 py-1 font-medium">
                          Apenas o Chefe Administrador pode desbloquear contas.
                        </div>
                      )}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </>
        )}

        {/* ================= EVENTS TAB (FOR BOTH ADMINS) ================= */}
        {activeTab === "events" && (
          <>
            <div className="bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/40 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-3">
                <Calendar className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" size={18} />
                <div className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                  <p className="font-semibold">Gestão de Eventos & Política de Retenção (3 dias):</p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {isChefe
                      ? "Eventos encerrados há mais de 3 dias saem do app automaticamente e passam para a lista de Excluídos, onde podem ser restaurados."
                      : "Como Funcionário Administrador, você pode cadastrar e gerenciar seus eventos oficiais."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {/* Alternador próprio do mural: cartões (padrão) ou tabela. */}
                <div className="flex items-center gap-1 bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setEventViewMode("cards")}
                    title="Mural em cartões (padrão)"
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      eventViewMode === "cards"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <LayoutGrid size={13} />
                    <span>Cartões</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventViewMode("table")}
                    title="Lista em tabela"
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      eventViewMode === "table"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <TableIcon size={13} />
                    <span>Tabela</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setEventViewFilter("active")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition ${
                    eventViewFilter === "active"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  Ativos ({events.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEventViewFilter("excluded");
                    loadDeletedEvents();
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition flex items-center gap-1.5 ${
                    eventViewFilter === "excluded"
                      ? "bg-slate-800 text-white shadow-xs"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Clock size={13} />
                  <span>Excluídos ({deletedEvents.length})</span>
                </button>
                {isChefe && (
                  <button
                    type="button"
                    disabled={isRunningRetention}
                    onClick={handleTriggerRetentionRoutine}
                    title="Executar a rotina de retenção agora"
                    className="p-1.5 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={isRunningRetention ? "animate-spin" : ""} />
                  </button>
                )}
              </div>
            </div>

            {eventViewFilter === "excluded" ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-slate-500">
                  <span>Eventos que saíram do app 3 dias após o término. Podem ser restaurados a qualquer momento.</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Exclusão recuperável
                  </span>
                </div>

                {loadingArchived ? (
                  <div className="text-center py-12 bg-white dark:bg-brand-card-dark rounded-3xl border border-dashed border-slate-200">
                    <RefreshCw className="w-6 h-6 text-slate-400 animate-spin mx-auto mb-2" />
                    <p className="text-xs text-slate-400">Consultando a lista de eventos excluídos...</p>
                  </div>
                ) : deletedEvents.length === 0 ? (
                  <div className="text-center py-12 bg-white dark:bg-brand-card-dark rounded-3xl border border-dashed border-slate-200 text-slate-400">
                    <Clock size={40} className="mx-auto mb-2 text-slate-300" />
                    <p className="text-xs font-semibold">Nenhum evento excluído no momento.</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Eventos encerrados há mais de 3 dias serão transferidos para cá automaticamente.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
                    {deletedEvents.map((dEv) => {
                      const payload: any = dEv.payload ?? {};
                      const dia = payload.day ?? payload.data_inicio?.slice?.(8, 10);
                      const mes = payload.month !== undefined ? payload.month + 1 : undefined;
                      const ano = payload.year ?? payload.data_inicio?.slice?.(0, 4);
                      const dataTexto =
                        dia && mes && ano ? `${dia}/${mes}/${ano}` : "Data não informada";
                      const localTexto = payload.location || payload.local || payload.cidade || "—";

                      return (
                        <div
                          key={dEv.id}
                          className="bg-slate-900 dark:bg-[#12161d] rounded-2xl border border-slate-700/60 dark:border-white/10 p-4 flex flex-col justify-between shadow-md text-white opacity-95 hover:opacity-100 hover:border-slate-500/70 transition"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-white/5">
                                {dEv.deletionReason === "auto_retention_3d"
                                  ? "Excluído (retenção 3 dias)"
                                  : "Excluído manualmente"}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400">{dataTexto}</span>
                            </div>
                            <h4 className="text-sm font-bold text-white leading-snug line-clamp-1">
                              {dEv.title}
                            </h4>
                            <p className="text-xs text-slate-300 mt-1 flex items-center gap-1">
                              <MapPin size={12} className="text-emerald-400 shrink-0" />
                              <span className="truncate">{localTexto}</span>
                            </p>
                            <p className="text-[10px] text-slate-400 mt-2">
                              Excluído em: {new Date(dEv.deletedAt).toLocaleDateString("pt-BR")}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              Tabela de origem: {dEv.sourceTable} #{dEv.sourceId}
                            </p>
                          </div>

                          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 font-semibold">
                              Snapshot preservado
                            </span>
                            {isChefe && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isRestoringEvent === dEv.id}
                                  onClick={() => handleRestoreEvent(dEv.id)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                >
                                  <RefreshCw
                                    size={12}
                                    className={isRestoringEvent === dEv.id ? "animate-spin" : ""}
                                  />
                                  <span>Restaurar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isPurgingEvent === dEv.id}
                                  onClick={() => handlePurgeEvent(dEv.id, dEv.title)}
                                  title="Excluir definitivamente"
                                  className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
              {/*
                Mural de eventos do painel (rodada 26).
                ------------------------------------------------------------
                Antes: `grid-cols-1 md:2 lg:3 2xl:4` espremia os cards em
                telas largas e deixava um vazio enorme à direita quando a
                lista era curta. Agora as colunas são ELÁSTICAS
                (`auto-fill` + `minmax`): aproveitam toda a largura, mantêm
                um card confortável e nunca criam espaços mortos.
              */}
              {/* `min(100%, 19rem)` limita a coluna à largura disponível:
                  nada de rolagem horizontal no celular. */}
              <div
                className="grid gap-3.5 sm:gap-4"
                style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 19rem), 1fr))" }}
              >
              {filteredEvents.length === 0 ? (
                <div className="col-span-full flex flex-col items-center justify-center py-16 text-center text-slate-400 bg-white dark:bg-brand-card-dark rounded-3xl border border-dashed border-slate-300 dark:border-white/10 p-8">
                  <Calendar size={48} className="text-slate-300 dark:text-slate-600 mb-3" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Nenhum evento encontrado na agenda.
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    Clique no botão abaixo para criar um novo evento e publicá-lo para todos os estudantes.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenAddEventModal}
                    className="mt-4 px-4 py-2 bg-brand-accent dark:bg-brand-primary dark:text-slate-900 text-white rounded-xl text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-all cursor-pointer shadow-sm"
                  >
                    <Plus size={15} />
                    <span>Cadastrar Novo Evento Agora</span>
                  </button>
                </div>
              ) : eventViewMode === "table" ? (
                /* Visão de tabela do mural (opcional; o padrão é cartões). */
                <div className="col-span-full bg-white dark:bg-brand-card-dark rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
                  <div className="admin-table-scroll">
                    <table className="admin-table text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-900">
                        <tr className="border-b border-white/10 text-white font-semibold">
                          <th className="py-3.5 px-4 bg-slate-900">Evento</th>
                          <th className="py-3.5 px-4 bg-slate-900">Data</th>
                          <th className="py-3.5 px-4 bg-slate-900">Cidade</th>
                          <th className="py-3.5 px-4 bg-slate-900">Valor</th>
                          {/*
                            Autoria e presença: o ADM precisa saber QUEM criou
                            o evento e quantas pessoas confirmaram. Antes o
                            organizador era sempre "Diretoria Escolar" e as
                            confirmações ficavam invisíveis no navegador de
                            cada visitante.
                          */}
                          <th className="py-3.5 px-4 bg-slate-900">Responsável</th>
                          {/*
                            Rodada 57 — autoria. Coluna EXCLUSIVA do Chefe
                            Administrador: Funcionário ADM vê a mesma tabela sem
                            esta coluna, e o valor nem chega a ser calculado.
                          */}
                          {isChefe && (
                            <th className="py-3.5 px-4 bg-slate-900">Adicionado por</th>
                          )}
                          <th className="py-3.5 px-4 bg-slate-900 text-center">Confirmados</th>
                          <th className="py-3.5 px-4 bg-slate-900 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                        {filteredEvents.map((ev) => {
                          const isMyEvent =
                            ev.creatorId && currentUser?.id ? ev.creatorId === currentUser.id : false;
                          const canModifyThisEvent = isChefe || (isFuncionario && isMyEvent);
                          return (
                            <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                              <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                                {ev.title}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {ev.day}/{String((ev.month ?? 0) + 1).padStart(2, "0")}/{ev.year} •{" "}
                                {ev.time || "14:00"}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                {cidadeDoEvento(ev)}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {ev.isPaid ? (ev.price ? `R$ ${ev.price}` : "Pago") : "Gratuito"}
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                <span className="font-semibold">
                                  {ev.authorizedByName || ev.creatorName || "—"}
                                </span>
                                {ev.creatorRole && (
                                  <span className="block text-[10px] text-slate-400">
                                    {ev.creatorRole}
                                  </span>
                                )}
                                {ev.isCanceled && (
                                  <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                    <Ban size={9} />
                                    cancelado
                                  </span>
                                )}
                              </td>
                              {isChefe &&
                                (() => {
                                  const autoria = autoriaDoEvento(ev);
                                  const nota = notaDaOrigem(autoria);
                                  return (
                                    <td
                                      className="py-3 px-4 text-slate-600 dark:text-slate-300 align-top"
                                      title={nota || undefined}
                                    >
                                      <span className="block font-semibold text-slate-900 dark:text-slate-100">
                                        {autoria.nome || "Autor não registrado"}
                                      </span>
                                      {autoria.conta && (
                                        <span className="block text-[10px] font-mono break-all text-slate-500 dark:text-slate-400">
                                          {autoria.conta}
                                        </span>
                                      )}
                                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {formatarCriadoEm(autoria.criadoEm)}
                                      </span>
                                      {nota && (
                                        <span className="block text-[9px] text-amber-700 dark:text-amber-400 mt-0.5">
                                          {nota}
                                        </span>
                                      )}
                                    </td>
                                  );
                                })()}
                              <td className="py-3 px-4 text-center">
                                <span className="font-mono font-semibold">
                                  {confirmadosPorEvento[ev.id] ?? 0}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  {onSelectEvent && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectEvent(ev)}
                                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Ver
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setViewingAuthEvent(ev)}
                                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Autorizações
                                  </button>
                                  {canModifyThisEvent && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditEventModal(ev)}
                                        className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        Editar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEventToDelete(ev)}
                                        title="Excluir evento"
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                filteredEvents.map((ev) => {
                  // Permission check for modifying this event
                  const isMyEvent =
                    ev.creatorId && currentUser?.id ? ev.creatorId === currentUser.id : false;
                  const canModifyThisEvent = isChefe || (isFuncionario && isMyEvent);

                  /*
                    Card do mural (rodada 27) — componente único em
                    `EventCardMural`. O mesmo componente desenha o card claro
                    (modo claro) e o card escuro do print (modo escuro), então
                    painel e mural do aluno nunca mais divergem.
                  */
                  return (
                    <EventCardMural
                      key={ev.id}
                      event={ev}
                      onOpen={onSelectEvent ? () => onSelectEvent(ev) : undefined}
                      onAutorizacoes={() => setViewingAuthEvent(ev)}
                      onEditar={canModifyThisEvent ? () => handleOpenEditEventModal(ev) : undefined}
                      onExcluir={canModifyThisEvent ? () => setEventToDelete(ev) : undefined}
                      bloqueadoParaEditar={!canModifyThisEvent}
                      seuEvento={!!isMyEvent}
                      /*
                        Autoria no card — rodada 57. Passada APENAS para o Chefe
                        Administrador. Para Funcionário ADM a prop é `null`, o
                        card não desenha o bloco e a função nem é chamada.
                      */
                      autoria={
                        isChefe
                          ? (() => {
                              const autoria = autoriaDoEvento(ev);
                              return {
                                nome: autoria.nome,
                                conta: autoria.conta,
                                criadoEm: autoria.criadoEm
                                  ? formatarCriadoEm(autoria.criadoEm)
                                  : null,
                                nota: notaDaOrigem(autoria),
                              };
                            })()
                          : null
                      }
                    />
                  );
                })
              )}
            </div>
              </>
          )}
          </>
        )}

        {/* TAB: Sugestões de eventos geradas pela IA */}
        {activeTab === "suggestions" && (
          <EventSuggestionsTab
            currentUser={currentUser}
            canApprove={isChefe}
            onShowToast={notifyAdmin}
            onRefreshEvents={onRefreshEvents}
          />
        )}

        {/* TAB: Solicitações de alteração de perfil aguardando um ADM */}
        {activeTab === "profileChanges" && (
          <ProfileChangesTab
            currentUser={currentUser}
            canReview={isChefe || isFuncionarioAdmin(currentUser)}
            onShowToast={notifyAdmin}
            onRefreshUsers={onRefreshEvents}
          />
        )}

        {/* TAB: Agenda pessoal de todos os usuários (com o dono de cada compromisso) */}
        {activeTab === "personal" && (
          <div className="mt-4 space-y-3">
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-2xl p-4">
              <h3 className="text-sm font-serif font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
                <CalendarPlus size={16} className="text-emerald-700 dark:text-emerald-400" />
                Agenda pessoal dos usuários
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-400 mt-0.5 leading-relaxed">
                Compromissos que cada pessoa cadastrou na própria conta. Não passam por
                aprovação e não aparecem no mural público — aqui serve para acompanhar o uso.
              </p>
            </div>

            {/* Resumo e busca */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {pessoaisFiltrados.length} de {pessoais.length} compromisso(s)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  · {new Set(pessoais.map((p) => p.ownerId)).size} usuário(s)
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setCarregandoPessoais(true);
                    try {
                      setPessoais(await listarEventosPessoais());
                    } finally {
                      setCarregandoPessoais(false);
                    }
                  }}
                  className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} className={carregandoPessoais ? "animate-spin" : ""} /> Atualizar
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={buscaPessoal}
                  onChange={(e) => setBuscaPessoal(e.target.value)}
                  placeholder="Buscar por dono, título ou cidade"
                  aria-label="Buscar compromissos pessoais"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-black/25 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            {carregandoPessoais && pessoais.length === 0 ? (
              <div className="bg-white dark:bg-brand-card-dark rounded-2xl border border-slate-200 dark:border-white/10 py-12 text-center">
                <RefreshCw size={22} className="animate-spin text-emerald-700 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Carregando compromissos...</p>
              </div>
            ) : pessoaisFiltrados.length === 0 ? (
              <div className="bg-white dark:bg-brand-card-dark rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-12 px-6 text-center">
                <CalendarPlus size={26} className="text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {pessoais.length === 0 ? "Nenhum compromisso cadastrado ainda" : "Nada encontrado"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  {pessoais.length === 0
                    ? 'Quando alguém usar o botão "Compromisso" no Mural, o item aparece aqui com o nome do dono.'
                    : "Tente outro termo de busca."}
                </p>
              </div>
            ) : (
              <div className="bg-white dark:bg-brand-card-dark rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
                <div className="admin-table-scroll">
                  <table className="w-full text-xs min-w-[52rem]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-white/5 text-left text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th scope="col" className="py-2.5 px-3 font-semibold">Compromisso</th>
                        <th scope="col" className="py-2.5 px-3 font-semibold">Dono</th>
                        <th scope="col" className="py-2.5 px-3 font-semibold">Data</th>
                        <th scope="col" className="py-2.5 px-3 font-semibold">Local</th>
                        <th scope="col" className="py-2.5 px-3 font-semibold">Tipo</th>
                        <th scope="col" className="py-2.5 px-3 font-semibold text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {pessoaisFiltrados.map((p) => {
                        const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
                        const passou = eventoPessoalPassou(p);

                        return (
                          <tr
                            key={p.id}
                            className={passou ? "opacity-55" : "hover:bg-slate-50/60 dark:hover:bg-white/[0.03]"}
                          >
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-800 dark:text-slate-100 max-w-[16rem] truncate">
                                {p.title}
                              </p>
                              {p.notes && (
                                <p className="text-[10px] text-slate-400 max-w-[16rem] truncate">{p.notes}</p>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center text-[9px] font-bold shrink-0 uppercase">
                                  {(p.ownerName || "?").slice(0, 2)}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[11rem]">
                                    {p.ownerName}
                                  </p>
                                  {p.ownerEmail && (
                                    <p className="text-[10px] text-slate-400 truncate max-w-[11rem]">
                                      {p.ownerEmail}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {String(p.day).padStart(2, "0")} {MESES[p.month]} {p.year}
                              {p.time && <span className="block text-[10px] text-slate-400">{p.time}</span>}
                              {passou && (
                                <span className="block text-[9px] font-sans font-semibold text-slate-400">já passou</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                              <span className="max-w-[12rem] truncate block">
                                {p.location || p.city || "—"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                                {p.category || "Pessoal"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Remover "${p.title}" da agenda de ${p.ownerName}?`)) return;
                                  const ok1 = await removerEventoPessoal(p.id, p.ownerId);
                                  if (ok1) {
                                    setPessoais((prev) => prev.filter((x) => x.id !== p.id));
                                    notifyAdmin("Compromisso removido.", "success");
                                  } else {
                                    notifyAdmin("Não foi possível remover o compromisso.", "error");
                                  }
                                }}
                                aria-label={`Remover ${p.title}`}
                                title="Remover compromisso"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: CONTAS ESCOLARES — lista SEPARADA dos usuários (exclusivo Chefe).
            Alunos e servidores ficam na aba "Contas"; a gestão das escolas fica
            aqui, com escola, cargo, senha visível e verificação próprios. */}
        {/*
          Comunicados. A escola vem do catálogo pelo `escolaId` do usuário: o
          que a Edge Function precisa é o SLUG, porque o id do catálogo é
          numérico e o banco usa uuid.
        */}
        {activeTab === "comunicados" && (
          <AnnouncementsAdminTab
            schoolSlug={escolaDoUsuario?.slug ?? null}
            schoolName={escolaDoUsuario?.shortName ?? null}
            podePublicarGlobal={isChefe}
            /*
              Lista real de escolas cadastradas, não o catálogo estático. O
              seletor oferece só o que existe no banco — assim não há como
              escolher uma escola e receber "instituição não encontrada".
            */
            escolas={escolasPerfil.map((e) => ({
              slug: e.slug,
              nome: e.shortName || e.name,
            }))}
            onShowToast={onShowToast}
          />
        )}

        {activeTab === "assinantes" && isChefe && (
          <SubscribersTab onShowToast={onShowToast} />
        )}

        {activeTab === "financeiro" && isChefe && (
          <FinanceTab onShowToast={onShowToast} />
        )}

        {activeTab === "schools" && isChefe && (
          <div className="mt-4 space-y-4">
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-serif font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
                  <Building2 size={16} className="text-emerald-700" />
                  Contas escolares das 6 escolas de Araucária
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-400 mt-0.5 leading-relaxed">
                  Lista separada do diretório de usuários. Aqui o Administrador Chefe cria,
                  verifica, bloqueia, redefine a senha e remove as credenciais da equipe
                  gestora de cada escola.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => { setShowAddInstModal(true); setNewInstErrors({}); }}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer hover-only-scale shadow-sm"
                >
                  <Plus size={13} />
                  <span>Nova conta escolar</span>
                </button>

                <button
                  type="button"
                  onClick={loadInstitutionalAccounts}
                  className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 rounded-xl text-xs font-semibold text-emerald-900 dark:text-emerald-300 hover:bg-emerald-100/50 transition flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw size={13} className={loadingAccounts ? "animate-spin" : ""} />
                  <span>Atualizar</span>
                </button>
              </div>
            </div>

            {/* Resumo: quantas das 6 escolas já têm acesso */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { label: "Contas escolares", valor: institutionalAccounts.length, tone: "bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10" },
                { label: "Ativas", valor: institutionalAccounts.filter((a) => a.ativo).length, tone: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50" },
                { label: "Verificadas", valor: institutionalAccounts.filter((a) => a.verificationStatus === "verified").length, tone: "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/50" },
                { label: "Escolas sem conta", valor: Math.max(0, ARAUCARIA_SCHOOLS.length - new Set(institutionalAccounts.map((a) => a.escolaId)).size), tone: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/50" },
              ].map((c) => (
                <div key={c.label} className={`rounded-xl border pl-2.5 pr-3 py-1.5 flex items-center gap-2 ${c.tone}`}>
                  <span className="text-sm font-display font-bold leading-none tabular-nums">{c.valor}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70 whitespace-nowrap">{c.label}</span>
                </div>
              ))}
            </div>

            {erroContasEscolares && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 p-3.5 text-xs text-red-800 dark:text-red-300">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <p className="font-semibold">Não foi possível carregar as contas escolares.</p>
                  <p className="opacity-90 mt-0.5">{erroContasEscolares}</p>
                  <button
                    type="button"
                    onClick={loadInstitutionalAccounts}
                    className="mt-2 font-bold underline cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                </div>
              </div>
            )}

            {loadingAccounts ? (
              <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                <RefreshCw className="w-6 h-6 text-emerald-700 animate-spin mx-auto mb-2" />
                <p className="text-xs text-slate-500">Carregando contas escolares...</p>
              </div>
            ) : institutionalAccounts.length === 0 && !erroContasEscolares ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 sm:p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
                  <Building2 size={22} />
                </div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Nenhuma conta escolar criada ainda
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                  Nenhuma das 6 escolas de Araucária tem credencial de acesso. Clique em{" "}
                  <strong className="text-slate-700 dark:text-slate-200">Nova conta escolar</strong>{" "}
                  para criar o acesso da equipe gestora.
                </p>
                <button
                  type="button"
                  onClick={() => { setShowAddInstModal(true); setNewInstErrors({}); }}
                  className="mt-4 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer hover-only-scale mx-auto"
                >
                  <Plus size={14} />
                  <span>Criar conta escolar</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {institutionalAccounts.map((acc) => {
                  const bloqueada = !acc.ativo;
                  const verificada = acc.verificationStatus === "verified";
                  return (
                    <div
                      key={acc.id}
                      className={`p-4 rounded-2xl border transition-all flex flex-col ${
                        bloqueada
                          ? "bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/40"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300 shadow-2xs"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            Escola #{acc.escolaId} · {acc.escolaSlug}
                          </span>
                          <h4 className="text-sm font-serif font-bold text-slate-900 dark:text-white leading-snug">
                            {acc.escolaNome}
                          </h4>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              verificada
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {verificada ? "Verificada" : "Pendente"}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              bloqueada
                                ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                                : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            }`}
                          >
                            {bloqueada ? "Bloqueada" : "Ativa"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 mb-3 text-xs text-slate-600 dark:text-slate-400">
                        <p className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Identificador:</span>
                          <code className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-emerald-800 dark:text-emerald-400">
                            {acc.identificador}
                          </code>
                        </p>
                        <p className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">E-mail:</span>
                          <span className="truncate">{acc.email}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Responsável:</span>
                          <span className="truncate">
                            {acc.responsavel}
                            {acc.cargo ? ` (${acc.cargo})` : ""}
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Senha:</span>
                          <code className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-slate-700 dark:text-slate-200">
                            {acc.password || "não definida"}
                          </code>
                        </p>
                        {acc.lastLogin && (
                          <p className="text-[11px] text-slate-400">
                            Último acesso: {new Date(acc.lastLogin).toLocaleDateString("pt-BR")}
                          </p>
                        )}
                      </div>

                      <div className="mt-auto flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                        {/* Rodada 26: ver e corrigir as informações da escola. */}
                        <button
                          type="button"
                          onClick={() => handleAbrirPerfilEscola(acc)}
                          title="Ver perfil da escola"
                          className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <Eye size={12} />
                          <span>Ver perfil</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAbrirPerfilEscola(acc, true)}
                          title="Editar informações da escola"
                          className="px-2.5 py-1 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <Edit3 size={12} />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleVerifySchoolAccount(acc, verificada ? "revoked" : "verified")}
                          className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <ShieldCheck size={12} />
                          <span>{verificada ? "Revogar" : "Verificar"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAccountToResetPassword(acc);
                            setNewPasswordValue("");
                          }}
                          className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                          <Lock size={12} />
                          <span>Alterar senha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleInstAccount(acc)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1 ${
                            bloqueada
                              ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                              : "bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/40"
                          }`}
                        >
                          {bloqueada ? <Unlock size={12} /> : <Lock size={12} />}
                          <span>{bloqueada ? "Desbloquear" : "Bloquear"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemoverContaEscolar(acc)}
                          aria-label={`Remover conta de ${acc.escolaNome}`}
                          title="Remover conta escolar"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL INSTITUCIONAL: ficha da escola — ver perfil e editar (rodada 26) */}
      <AnimatePresence>
        {escolaPerfilAberta && (
          <SchoolProfileModal
            escola={escolaPerfilAberta}
            podeEditar={isChefe}
            autor={currentUser?.nome || "ADM Chefe"}
            iniciarEmEdicao={escolaPerfilEdicao}
            onClose={() => {
              setEscolaPerfilSlug(null);
              setEscolaPerfilEdicao(false);
            }}
            onSalvo={async () => {
              await recarregarPerfisEscolas();
              onShowToast?.("Informações da escola salvas.", "success");
            }}
            onShowToast={onShowToast}
          />
        )}
      </AnimatePresence>

      {/* MODAL INSTITUCIONAL: Criar conta de acesso de uma escola (exclusivo Chefe) */}
      <AnimatePresence>
        {showAddInstModal && isChefe && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl p-5 sm:p-6 w-full max-w-lg border border-emerald-200/60 dark:border-white/10 shadow-2xl my-auto"
            >
              <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
                    <Building2 size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Nova conta escolar
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Vai para a lista de contas escolares, separada dos usuários
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddInstModal(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  aria-label="Fechar"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 py-4">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Escola
                  </label>
                  <select
                    value={newInstForm.escolaSlug}
                    onChange={(e) => {
                      const escola = ARAUCARIA_SCHOOLS.find((x) => x.slug === e.target.value);
                      setNewInstForm((f) => ({
                        ...f,
                        escolaSlug: e.target.value,
                        /*
                          Sugestões preenchidas a partir do slug, mas SEMPRE
                          reescritas ao trocar de escola: antes o `f.email || ...`
                          mantinha o e-mail da escola anterior e a conta saía
                          com a credencial errada.
                        */
                        email: `${e.target.value.replace(/-/g, ".")}@escola.pr.gov.br`,
                        identificador: `${escola?.slug || e.target.value}`,
                      }));
                    }}
                    className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100"
                  >
                    {ARAUCARIA_SCHOOLS.map((escola) => (
                      <option key={escola.slug} value={escola.slug}>
                        {escola.name}
                      </option>
                    ))}
                  </select>
                  {newInstErrors.escolaSlug && (
                    <p className="text-[11px] text-red-600 mt-1">{newInstErrors.escolaSlug}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Identificador de acesso
                    </label>
                    <input
                      type="text"
                      value={newInstForm.identificador}
                      onChange={(e) => setNewInstForm((f) => ({ ...f, identificador: e.target.value }))}
                      placeholder="escola.szymanski"
                      className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100 font-mono"
                    />
                    {newInstErrors.identificador && (
                      <p className="text-[11px] text-red-600 mt-1">{newInstErrors.identificador}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      E-mail institucional
                    </label>
                    <input
                      type="email"
                      value={newInstForm.email}
                      onChange={(e) => setNewInstForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="escola@escola.pr.gov.br"
                      className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100"
                    />
                    {newInstErrors.email && (
                      <p className="text-[11px] text-red-600 mt-1">{newInstErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Responsável
                    </label>
                    <input
                      type="text"
                      value={newInstForm.responsavel}
                      onChange={(e) => setNewInstForm((f) => ({ ...f, responsavel: e.target.value }))}
                      placeholder="Nome do diretor(a)"
                      className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100"
                    />
                    {newInstErrors.responsavel && (
                      <p className="text-[11px] text-red-600 mt-1">{newInstErrors.responsavel}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Cargo
                    </label>
                    <input
                      type="text"
                      value={newInstForm.cargo}
                      onChange={(e) => setNewInstForm((f) => ({ ...f, cargo: e.target.value }))}
                      placeholder="Diretor(a)"
                      className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100"
                    />
                    {newInstErrors.cargo && (
                      <p className="text-[11px] text-red-600 mt-1">{newInstErrors.cargo}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Senha inicial
                  </label>
                  <input
                    type="text"
                    value={newInstForm.password}
                    onChange={(e) => setNewInstForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full mt-1 h-10 px-3 text-xs rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-slate-800 dark:text-slate-100 font-mono"
                  />
                  {newInstErrors.password && (
                    <p className="text-[11px] text-red-600 mt-1">{newInstErrors.password}</p>
                  )}
                  <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-1.5 leading-snug">
                    Anote e entregue à escola. A conta é criada com troca de senha obrigatória no
                    primeiro acesso.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddInstModal(false)}
                  className="flex-1 h-10 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleCreateInstitutionalAccount}
                  disabled={isCreatingInst}
                  className="flex-1 h-10 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  {isCreatingInst ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" /> Criando...
                    </>
                  ) : (
                    <>
                      <Plus size={14} /> Criar conta
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL INSTITUCIONAL: Redefinir Senha da Escola */}
      <AnimatePresence>
        {accountToResetPassword && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-serif font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Lock size={18} className="text-emerald-700" />
                  Alterar senha da conta escolar
                </h3>
                <button
                  type="button"
                  onClick={() => setAccountToResetPassword(null)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
                Nova senha para o <strong>{accountToResetPassword.escolaNome}</strong> (identificador{" "}
                <code>{accountToResetPassword.identificador}</code>). A conta volta a exigir troca de senha no próximo acesso.
              </p>

              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nova senha escolar (mínimo 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPasswordValue}
                    onChange={(e) => setNewPasswordValue(e.target.value)}
                    placeholder="Digite a nova senha segura..."
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAccountToResetPassword(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isResettingPassword}
                    className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-xl hover:bg-emerald-900 transition flex items-center gap-1.5"
                  >
                    {isResettingPassword ? "Salvando..." : "Salvar Nova Senha"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= MODALS ================= */}

      {/* MODAL 1: Alterar Nível de Permissão (Chefe Admin Only) */}
      <AnimatePresence>
        {userToChangeRole && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex flex-col gap-4 my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                    <Crown size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Alterar Nível de Permissão
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {userToChangeRole.nome || userToChangeRole.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isSavingRole && setUserToChangeRole(null)}
                  disabled={isSavingRole}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Selecione o nível de privilégio que deseja atribuir a este usuário no banco escolar:
              </div>

              {/* Role Selection Options */}
              <div className="flex flex-col gap-2.5">
                {/* Option 1: Chefe Administrador */}
                <label
                  onClick={() => setSelectedRoleOption("chefe")}
                  className={`p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition-all ${
                    selectedRoleOption === "chefe"
                      ? "border-amber-500 bg-amber-50/80 dark:bg-amber-950/40 shadow-xs ring-1 ring-amber-500"
                      : "border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                  }`}
                >
                  <input
                    type="radio"
                    name="roleOption"
                    value="chefe"
                    checked={selectedRoleOption === "chefe"}
                    onChange={() => setSelectedRoleOption("chefe")}
                    className="mt-1 accent-amber-500"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900 dark:text-amber-200">
                      <Crown size={14} className="text-amber-500" />
                      <span>Chefe Administrador</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Controle total: pode gerenciar usuários, alterar permissões, bloquear contas e editar/excluir todos os eventos.
                    </p>
                  </div>
                </label>

                {/* Option 2: Funcionário Administrador */}
                <label
                  onClick={() => setSelectedRoleOption("funcionario")}
                  className={`p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition-all ${
                    selectedRoleOption === "funcionario"
                      ? "border-blue-500 bg-blue-50/80 dark:bg-blue-950/40 shadow-xs ring-1 ring-blue-500"
                      : "border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                  }`}
                >
                  <input
                    type="radio"
                    name="roleOption"
                    value="funcionario"
                    checked={selectedRoleOption === "funcionario"}
                    onChange={() => setSelectedRoleOption("funcionario")}
                    className="mt-1 accent-blue-500"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs text-blue-900 dark:text-blue-200">
                      <ShieldCheck size={14} className="text-blue-500" />
                      <span>Funcionário Administrador</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Acesso intermediário: visualiza o diretório escolar completo e cadastra/gerencia seus próprios eventos.
                    </p>
                  </div>
                </label>

                {/* Option 3: Usuário Comum / Aluno */}
                <label
                  onClick={() => setSelectedRoleOption("user")}
                  className={`p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition-all ${
                    selectedRoleOption === "user"
                      ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 shadow-xs ring-1 ring-emerald-500"
                      : "border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5"
                  }`}
                >
                  <input
                    type="radio"
                    name="roleOption"
                    value="user"
                    checked={selectedRoleOption === "user"}
                    onChange={() => setSelectedRoleOption("user")}
                    className="mt-1 accent-emerald-500"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-800 dark:text-slate-200">
                      <UserIcon size={14} className="text-slate-500" />
                      <span>Usuário Comum (Aluno / Responsável)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Acesso padrão ao feed e calendário de eventos sem privilégios administrativos.
                    </p>
                  </div>
                </label>
              </div>

              {/* Actions with Anti-Double-Click debounce state */}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setUserToChangeRole(null)}
                  disabled={isSavingRole}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={handleConfirmChangeRole}
                  disabled={isSavingRole}
                  className="flex-1 h-10 rounded-xl bg-brand-accent hover:bg-brand-accent/90 dark:bg-brand-primary dark:text-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isSavingRole ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Salvando no Banco...</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} />
                      <span>Salvar Permissão</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 2: Bloquear Conta de Usuário */}
      <AnimatePresence>
        {userToBlock && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex flex-col gap-4 text-center my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-orange-100 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 flex items-center justify-center mx-auto">
                <Lock size={24} />
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Bloquear Acesso Escolar?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Tem certeza que deseja bloquear a conta de{" "}
                  <strong>{userToBlock.nome || userToBlock.email}</strong>? O usuário será impedido de entrar no sistema até ser desbloqueado por um Chefe Administrador.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserToBlock(null)}
                  disabled={isBlocking}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmBlockUser}
                  disabled={isBlocking}
                  className="flex-1 h-10 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isBlocking ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Bloqueando...</span>
                    </>
                  ) : (
                    <>
                      <Lock size={14} />
                      <span>Sim, Bloquear</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 3: Desbloquear Conta */}
      <AnimatePresence>
        {userToUnblock && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex flex-col gap-4 text-center my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Unlock size={24} />
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Desbloquear Acesso Escolar?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Deseja restabelecer o acesso de{" "}
                  <strong>{userToUnblock.nome || userToUnblock.email}</strong>? Ele poderá entrar novamente no portal escolar imediatamente.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserToUnblock(null)}
                  disabled={isUnblocking}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmUnblockUser}
                  disabled={isUnblocking}
                  className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isUnblocking ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Desbloqueando...</span>
                    </>
                  ) : (
                    <>
                      <Unlock size={14} />
                      <span>Sim, Desbloquear</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 4: Excluir Usuário (Soft Delete) */}
      <AnimatePresence>
        {userToDelete && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex flex-col gap-4 text-center my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                <Trash2 size={24} />
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Excluir / Suspender Conta?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Tem certeza que deseja desativar a conta de{" "}
                  <strong>{userToDelete.nome || userToDelete.email}</strong>? A conta será movida para a aba de contas suspensas.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserToDelete(null)}
                  disabled={isDeletingUser}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmDeleteUser}
                  disabled={isDeletingUser}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isDeletingUser ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Excluindo...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Sim, Excluir</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 5: Exclusão Definitiva (Permanent Delete from DB) */}
      <AnimatePresence>
        {userToPermanentDelete && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-red-200 dark:border-red-900/50 text-slate-800 dark:text-slate-100 flex flex-col gap-4 text-center my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto border border-red-200 dark:border-red-800">
                <Trash2 size={24} />
              </div>

              <div>
                <h3 className="text-base font-bold text-red-600 dark:text-red-400">
                  Excluir Definitivamente?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  ATENÇÃO: A conta de{" "}
                  <strong>{userToPermanentDelete.nome || userToPermanentDelete.email}</strong> será{" "}
                  <strong>removida permanentemente</strong> do banco de dados (Supabase / local). Esta ação não pode ser desfeita!
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserToPermanentDelete(null)}
                  disabled={isPermanentDeleting}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmPermanentDeleteUser}
                  disabled={isPermanentDeleting}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isPermanentDeleting ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Excluindo...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Excluir Definitivo</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 6: Excluir Evento */}
      <AnimatePresence>
        {eventToDelete && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 flex flex-col gap-4 text-center my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                <Trash2 size={24} />
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Excluir Evento da Agenda?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Tem certeza que deseja remover o evento <strong>"{eventToDelete.title}"</strong> da agenda da escola?
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEventToDelete(null)}
                  disabled={isDeletingEvent}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmDeleteEvent}
                  disabled={isDeletingEvent}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isDeletingEvent ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Excluindo...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Sim, Excluir</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 7: Editar Usuário Completo */}
      <AnimatePresence>
        {editingUser && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 15 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 relative text-slate-800 dark:text-slate-100 my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-brand-primary/20 text-brand-accent dark:text-brand-primary flex items-center justify-center font-bold">
                    <Edit3 size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Modificar Dados Cadastrais
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ID: {editingUser.id} • {editingUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isSavingUser && setEditingUser(null)}
                  disabled={isSavingUser}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="flex flex-col gap-3.5 mt-4">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    value={editFormData.nome}
                    onChange={(e) => setEditFormData({ ...editFormData, nome: e.target.value })}
                    className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Endereço de E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={editFormData.email}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Instituição / Escola
                    </label>
                    <input
                      type="text"
                      value={editFormData.institution}
                      onChange={(e) => setEditFormData({ ...editFormData, institution: e.target.value })}
                      className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Função / Cargo
                    </label>
                    <select
                      value={editFormData.role}
                      onChange={(e) => setEditFormData({ ...editFormData, role: e.target.value })}
                      className="w-full h-10 px-2 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    >
                      <option value="Aluno">Aluno</option>
                      <option value="Professor">Professor</option>
                      <option value="Diretor">Diretor</option>
                      <option value="Funcionário">Funcionário</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      CPF
                    </label>
                    <input
                      type="text"
                      placeholder="000.000.000-00"
                      value={editFormData.cpf}
                      onChange={(e) => setEditFormData({ ...editFormData, cpf: e.target.value })}
                      className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none font-mono"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Telefone
                    </label>
                    <input
                      type="text"
                      placeholder="(00) 00000-0000"
                      value={editFormData.phone}
                      onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                      className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-6 pt-2 border-t border-slate-100 dark:border-white/10">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.isAdmin}
                      onChange={(e) => setEditFormData({ ...editFormData, isAdmin: e.target.checked })}
                      className="w-4 h-4 rounded accent-brand-accent"
                    />
                    <span>Privilégios de Administrador</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={editFormData.ativo}
                      onChange={(e) => setEditFormData({ ...editFormData, ativo: e.target.checked })}
                      className="w-4 h-4 rounded accent-brand-accent"
                    />
                    <span>Conta Ativa</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 mt-4 pt-4 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    disabled={isSavingUser}
                    className="px-4 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingUser}
                    className="px-5 h-10 rounded-xl bg-brand-accent hover:bg-brand-accent/90 dark:bg-brand-primary dark:text-slate-900 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    {isSavingUser ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <>
                        <Save size={14} />
                        <span>Salvar Modificações</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 8: Cadastrar Novo Evento */}
      <AnimatePresence>
        {isAddingEvent && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 15 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 relative text-slate-800 dark:text-slate-100 my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-brand-accent text-white flex items-center justify-center font-bold">
                    <Calendar size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Cadastrar Novo Evento
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      O evento será publicado no Feed e no Calendário Escolar
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isSavingEvent && setIsAddingEvent(false)}
                  disabled={isSavingEvent}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveNewEvent} className="flex flex-col gap-3 mt-4">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Título do Evento *
                  </label>
                  <input
                    type="text"
                    required
                    value={eventFormData.title}
                    onChange={(e) => setEventFormData({ ...eventFormData, title: e.target.value })}
                    placeholder="Ex: Feira de Ciências 2026, Festa Junina..."
                    className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Localização / Endereço *
                  </label>
                  <input
                    type="text"
                    required
                    value={eventFormData.location}
                    onChange={(e) => setEventFormData({ ...eventFormData, location: e.target.value })}
                    className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Dia
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required
                      value={eventFormData.day}
                      onChange={(e) => setEventFormData({ ...eventFormData, day: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs text-center bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Mês
                    </label>
                    <select
                      value={eventFormData.month}
                      onChange={(e) => setEventFormData({ ...eventFormData, month: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    >
                      {monthNames.map((m, idx) => (
                        <option key={idx} value={idx}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Ano
                    </label>
                    <select
                      value={eventFormData.year}
                      onChange={(e) => setEventFormData({ ...eventFormData, year: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    >
                      {getEventYearOptions().map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Horário
                    </label>
                    <input
                      type="text"
                      required
                      value={eventFormData.time}
                      onChange={(e) => setEventFormData({ ...eventFormData, time: e.target.value })}
                      placeholder="14:00"
                      className="w-full h-10 px-2 text-xs text-center bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={eventFormData.isPaid}
                      onChange={(e) => setEventFormData({ ...eventFormData, isPaid: e.target.checked })}
                      className="w-4 h-4 rounded accent-brand-accent"
                    />
                    <span>Evento Pago</span>
                  </label>

                  {eventFormData.isPaid && (
                    <input
                      type="text"
                      placeholder="Valor (ex: 15,00)"
                      value={eventFormData.price}
                      onChange={(e) => setEventFormData({ ...eventFormData, price: e.target.value })}
                      className="flex-1 h-9 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:outline-none"
                    />
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Descrição & Requisitos
                  </label>
                  <textarea
                    rows={2}
                    value={eventFormData.requirements}
                    onChange={(e) => setEventFormData({ ...eventFormData, requirements: e.target.value })}
                    className="w-full p-2.5 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 mt-2 pt-3 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsAddingEvent(false)}
                    disabled={isSavingEvent}
                    className="px-4 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingEvent}
                    className="px-5 h-10 rounded-xl bg-brand-accent hover:bg-brand-accent/90 dark:bg-brand-primary dark:text-slate-900 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    {isSavingEvent ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Publicando...</span>
                      </>
                    ) : (
                      <>
                        <Save size={14} />
                        <span>Publicar Evento</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 9: Editar Evento */}
      <AnimatePresence>
        {editingEvent && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 15 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 relative text-slate-800 dark:text-slate-100 my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
                    <Edit3 size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Editar Evento Escolar
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ID: {editingEvent.id} • {editingEvent.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isSavingEvent && setEditingEvent(null)}
                  disabled={isSavingEvent}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEditEvent} className="flex flex-col gap-3 mt-4">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Título do Evento *
                  </label>
                  <input
                    type="text"
                    required
                    value={eventFormData.title}
                    onChange={(e) => setEventFormData({ ...eventFormData, title: e.target.value })}
                    className="w-full h-10 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                  />
                </div>

                <AddressSearchInput
                  label="Localização *"
                  required
                  value={eventFormData.location}
                  onChange={(valor) =>
                    setEventFormData((atual) => ({ ...atual, location: valor }))
                  }
                  onSelect={(sugestao) => {
                    setEventCoords({ lat: sugestao.lat, lng: sugestao.lng, city: sugestao.city });
                    setEventCity(sugestao.city);
                  }}
                  hint="Digite a rua, o número ou o nome do local. Selecione um resultado para marcar o ponto no mapa."
                />

                <div className="grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Dia
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required
                      value={eventFormData.day}
                      onChange={(e) => setEventFormData({ ...eventFormData, day: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs text-center bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Mês
                    </label>
                    <select
                      value={eventFormData.month}
                      onChange={(e) => setEventFormData({ ...eventFormData, month: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    >
                      {monthNames.map((m, idx) => (
                        <option key={idx} value={idx}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Ano
                    </label>
                    <select
                      value={eventFormData.year}
                      onChange={(e) => setEventFormData({ ...eventFormData, year: Number(e.target.value) })}
                      className="w-full h-10 px-2 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    >
                      {getEventYearOptions().map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Horário
                    </label>
                    <input
                      type="text"
                      required
                      value={eventFormData.time}
                      onChange={(e) => setEventFormData({ ...eventFormData, time: e.target.value })}
                      className="w-full h-10 px-2 text-xs text-center bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={eventFormData.isPaid}
                      onChange={(e) => setEventFormData({ ...eventFormData, isPaid: e.target.checked })}
                      className="w-4 h-4 rounded accent-brand-accent"
                    />
                    <span>Evento Pago</span>
                  </label>

                  {eventFormData.isPaid && (
                    <input
                      type="text"
                      placeholder="Valor"
                      value={eventFormData.price}
                      onChange={(e) => setEventFormData({ ...eventFormData, price: e.target.value })}
                      className="flex-1 h-9 px-3 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:outline-none"
                    />
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Descrição & Requisitos
                  </label>
                  <textarea
                    rows={2}
                    value={eventFormData.requirements}
                    onChange={(e) => setEventFormData({ ...eventFormData, requirements: e.target.value })}
                    className="w-full p-2.5 text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-brand-accent focus:outline-none resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 mt-2 pt-3 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingEvent(null)}
                    disabled={isSavingEvent}
                    className="px-4 h-10 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingEvent}
                    className="px-5 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    {isSavingEvent ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <>
                        <Save size={14} />
                        <span>Salvar Modificações</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
        {/* MODAL: Visualizar Detalhes do Usuário (dados pessoais — EXCLUSIVO do Chefe Admin) */}
        {userToViewDetails && isChefe && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-brand-card-dark rounded-3xl p-5 sm:p-6 w-full max-w-md border border-brand-primary/20 dark:border-white/10 shadow-2xl relative my-auto max-h-[90vh] flex flex-col"
            >
              <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-white/10 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-brand-primary/20 text-brand-accent dark:text-brand-primary">
                    <UserIcon size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      Ficha Cadastral
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Informações completas do usuário
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setUserToViewDetails(null); setShowUserPassword(false); setPasswordCopied(false); }}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4 py-4 overflow-y-auto pr-1">
                {/* User Avatar + Identity */}
                <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-black/30 border border-slate-100 dark:border-white/5">
                  <div className="w-14 h-14 rounded-2xl bg-brand-primary/20 text-brand-accent dark:text-brand-primary flex items-center justify-center font-bold text-lg uppercase shrink-0 overflow-hidden border border-brand-primary/30">
                    {userToViewDetails.foto_perfil ? (
                      <img
                        src={userToViewDetails.foto_perfil}
                        alt={userToViewDetails.nome}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (userToViewDetails.nome || userToViewDetails.email || "U").slice(0, 1)
                    )}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-base text-slate-900 dark:text-white truncate">
                      {userToViewDetails.nome || "Usuário Escolar"}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                      {userToViewDetails.email}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {isChefeAdmin(userToViewDetails) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                          <Crown size={11} /> Chefe ADM
                        </span>
                      ) : isFuncionarioAdmin(userToViewDetails) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                          <ShieldCheck size={11} /> Funcionário ADM
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                          <UserIcon size={11} /> {userToViewDetails.role || "Aluno"}
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          userToViewDetails.ativo === false
                            ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {userToViewDetails.ativo === false ? "🔴 Bloqueado" : "🟢 Ativo"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Profile Fields */}
                <div className="space-y-2.5 text-xs">
                  {userToViewDetails.cpf && (
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-100 dark:border-white/5">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Tag size={13} /> CPF:
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                        {userToViewDetails.cpf}
                      </span>
                    </div>
                  )}

                  {/* Senha da conta — EXCLUSIVO do Chefe Administrador */}
                  {isChefe && (
                  <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5 shrink-0">
                        <KeyRound size={13} className="text-amber-600 dark:text-amber-400" />
                        Senha:
                      </span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {userToViewDetails.password
                            ? showUserPassword
                              ? userToViewDetails.password
                              : "•".repeat(Math.min(userToViewDetails.password.length, 12))
                            : "não definida"}
                        </span>

                        {userToViewDetails.password && (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowUserPassword((v) => !v)}
                              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                              title={showUserPassword ? "Ocultar senha" : "Mostrar senha"}
                              aria-label={showUserPassword ? "Ocultar senha" : "Mostrar senha"}
                            >
                              {showUserPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditandoSenha((v) => !v);
                                setNovaSenha("");
                              }}
                              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                              title={editandoSenha ? "Cancelar alteração" : "Alterar senha"}
                              aria-label={editandoSenha ? "Cancelar alteração de senha" : "Alterar senha"}
                            >
                              <Pencil size={13} />
                            </button>

                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(userToViewDetails.password || "");
                                  setPasswordCopied(true);
                                  setTimeout(() => setPasswordCopied(false), 2000);
                                } catch (_) {
                                  notifyAdmin("Não foi possível copiar a senha.", "warning");
                                }
                              }}
                              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                              title="Copiar senha"
                              aria-label="Copiar senha"
                            >
                              {passwordCopied ? (
                                <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy size={13} />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-[10px] text-amber-700/80 dark:text-amber-400/70 mt-1 leading-snug">
                      Visível apenas para o Chefe Administrador. Oriente o usuário a trocar no primeiro acesso.
                    </p>

                    {/* Alteração da senha — o Chefe Admin pode corrigir a senha do usuário */}
                    {editandoSenha && (
                      <div className="mt-2 pt-2 border-t border-amber-200/70 dark:border-amber-900/40 space-y-1.5">
                        <label
                          htmlFor="nova-senha-ficha"
                          className="block text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                        >
                          Nova senha para este usuário
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            id="nova-senha-ficha"
                            type="text"
                            value={novaSenha}
                            onChange={(e) => setNovaSenha(e.target.value)}
                            placeholder="Digite a nova senha"
                            autoComplete="new-password"
                            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-black/30 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                          <button
                            type="button"
                            disabled={salvandoSenha || novaSenha.trim().length < 4}
                            onClick={async () => {
                              if (!userToViewDetails || novaSenha.trim().length < 4) return;
                              setSalvandoSenha(true);
                              try {
                                await onUpdateUser(userToViewDetails.id, {
                                  password: novaSenha.trim(),
                                });
                                setEditandoSenha(false);
                                setNovaSenha("");
                                notifyAdmin("Senha alterada com sucesso.", "success");
                              } catch (err: any) {
                                notifyAdmin(err?.message || "Não foi possível alterar a senha.", "error");
                              } finally {
                                setSalvandoSenha(false);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                          >
                            {salvandoSenha ? "Salvando..." : "Salvar"}
                          </button>
                        </div>
                        <p className="text-[10px] text-amber-700/70 dark:text-amber-400/60 leading-snug">
                          Mínimo de 4 caracteres. A senha fica visível na ficha depois de salva.
                        </p>
                      </div>
                    )}
                  </div>
                  )}

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-100 dark:border-white/5">
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Building2 size={13} /> Instituição:
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 text-right max-w-[200px] truncate">
                      {userToViewDetails.institution || "Escola Estadual Helena Wysocki"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-100 dark:border-white/5">
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Phone size={13} /> Telefone:
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                      {userToViewDetails.phone || "Não cadastrado"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-black/20 border border-slate-100 dark:border-white/5">
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Clock size={13} /> Última Atividade:
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                      {formatDateTimeBR(userToViewDetails.lastActiveAt || userToViewDetails.updatedAt || userToViewDetails.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Real Usage Stats */}
                {(() => {
                  const s = calculateRealUserStats(userToViewDetails.id, events);
                  return (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/30 text-center">
                        <div className="text-base font-bold text-blue-700 dark:text-blue-300 font-mono">
                          {s.participatedEventsCount}
                        </div>
                        <div className="text-[10px] text-blue-600 dark:text-blue-400">Inscrições</div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/30 text-center">
                        <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono">
                          {s.routesCalculatedCount}
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Rotas</div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/30 text-center">
                        <div className="text-base font-bold text-purple-700 dark:text-purple-300 font-mono">
                          {s.createdEventsCount}
                        </div>
                        <div className="text-[10px] text-purple-600 dark:text-purple-400">Criados</div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Footer Buttons */}
              <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center gap-2 shrink-0">
                {isChefe && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = userToViewDetails;
                      setUserToViewDetails(null);
                      setUserForMobileActions(target);
                    }}
                    className="flex-1 h-11 rounded-2xl bg-brand-accent dark:bg-brand-primary text-white dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer hover-only-scale shadow-sm"
                  >
                    <MoreVertical size={15} />
                    <span>Ações Administrativas</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => { setUserToViewDetails(null); setShowUserPassword(false); setPasswordCopied(false); }}
                  className={`h-11 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center transition-all cursor-pointer hover-only-scale ${
                    isChefe ? "px-5" : "w-full"
                  }`}
                >
                  Fechar
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* MODAL: Menu de Ações Administrativas Mobile (Exclusivo para CHEFE_ADMIN) */}
        {userForMobileActions && isChefe && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              className="bg-white dark:bg-brand-card-dark rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 w-full max-w-md border-t sm:border border-brand-primary/20 dark:border-white/10 shadow-2xl relative my-auto max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-primary/20 text-brand-accent dark:text-brand-primary flex items-center justify-center font-bold text-sm uppercase">
                    {(userForMobileActions.nome || userForMobileActions.email || "U").slice(0, 1)}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {userForMobileActions.nome || "Usuário"}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                      {userForMobileActions.email}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setUserForMobileActions(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Action Buttons List */}
              <div className="space-y-2 py-4">
                {/* 1. Alterar Administrador / Nível */}
                <button
                  type="button"
                  onClick={() => {
                    const u = userForMobileActions;
                    setUserForMobileActions(null);
                    handleOpenChangeRoleModal(u);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/50 flex items-center gap-3 text-left transition-all cursor-pointer hover-only-scale"
                >
                  <div className="p-2 rounded-xl bg-amber-200/60 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 shrink-0">
                    <Crown size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold">Alterar Administrador / Cargo</div>
                    <div className="text-[11px] text-amber-700/80 dark:text-amber-400">
                      Promover ou rebaixar entre Chefe, Funcionário e Aluno
                    </div>
                  </div>
                </button>

                {/* 2. Editar Dados Cadastrais */}
                <button
                  type="button"
                  onClick={() => {
                    const u = userForMobileActions;
                    setUserForMobileActions(null);
                    handleOpenEditModal(u);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/10 flex items-center gap-3 text-left transition-all cursor-pointer hover-only-scale"
                >
                  <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 shrink-0">
                    <Edit3 size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold">Editar Dados Cadastrais</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Alterar nome, e-mail, telefone ou instituição
                    </div>
                  </div>
                </button>

                {/* 3. Bloquear / Desbloquear Usuário */}
                <button
                  type="button"
                  onClick={() => {
                    const u = userForMobileActions;
                    setUserForMobileActions(null);
                    if (u.ativo === false) {
                      setUserToUnblock(u);
                    } else {
                      handleOpenBlockModal(u);
                    }
                  }}
                  disabled={
                    currentUser?.id === userForMobileActions.id ||
                    (currentUser?.email &&
                      userForMobileActions.email &&
                      currentUser.email.toLowerCase() === userForMobileActions.email.toLowerCase())
                  }
                  className="w-full p-3.5 rounded-2xl bg-orange-50/80 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-900/40 text-orange-900 dark:text-orange-200 border border-orange-200 dark:border-orange-800/50 flex items-center gap-3 text-left transition-all cursor-pointer hover-only-scale disabled:opacity-40"
                >
                  <div className="p-2 rounded-xl bg-orange-200/60 dark:bg-orange-900/60 text-orange-700 dark:text-orange-300 shrink-0">
                    {userForMobileActions.ativo === false ? <Unlock size={18} /> : <Lock size={18} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold">
                      {userForMobileActions.ativo === false ? "Desbloquear Conta" : "Bloquear Usuário"}
                    </div>
                    <div className="text-[11px] text-orange-700/80 dark:text-orange-400">
                      {userForMobileActions.ativo === false
                        ? "Restaurar acesso e permissões"
                        : "Suspender temporariamente o acesso do usuário"}
                    </div>
                  </div>
                </button>

                {/* 4. Excluir Usuário */}
                <button
                  type="button"
                  onClick={() => {
                    const u = userForMobileActions;
                    setUserForMobileActions(null);
                    setUserToDelete(u);
                  }}
                  disabled={
                    currentUser?.id === userForMobileActions.id ||
                    (currentUser?.email &&
                      userForMobileActions.email &&
                      currentUser.email.toLowerCase() === userForMobileActions.email.toLowerCase())
                  }
                  className="w-full p-3.5 rounded-2xl bg-red-50/80 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-900 dark:text-red-200 border border-red-200 dark:border-red-800/50 flex items-center gap-3 text-left transition-all cursor-pointer hover-only-scale disabled:opacity-40"
                >
                  <div className="p-2 rounded-xl bg-red-200/60 dark:bg-red-900/60 text-red-700 dark:text-red-300 shrink-0">
                    <Trash2 size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold">Excluir Usuário</div>
                    <div className="text-[11px] text-red-700/80 dark:text-red-400">
                      Remover este usuário do sistema
                    </div>
                  </div>
                </button>

                {/* 5. Impersonate (se configurado) */}
                {onImpersonateUser &&
                  currentUser?.id !== userForMobileActions.id &&
                  currentUser?.email?.toLowerCase() !== userForMobileActions.email?.toLowerCase() && (
                    <button
                      type="button"
                      onClick={() => {
                        const u = userForMobileActions;
                        setUserForMobileActions(null);
                        onImpersonateUser(u);
                      }}
                      className="w-full p-3.5 rounded-2xl bg-brand-primary/15 hover:bg-brand-primary/25 text-brand-accent dark:text-brand-primary border border-brand-primary/30 flex items-center gap-3 text-left transition-all cursor-pointer hover-only-scale"
                    >
                      <div className="p-2 rounded-xl bg-brand-primary/30 text-brand-accent dark:text-brand-primary shrink-0">
                        <LogIn size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold">Entrar nesta Conta (Impersonar)</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Navegar no app visualizando exatamente o que este aluno vê
                        </div>
                      </div>
                    </button>
                  )}
              </div>

              {/* Cancel Button */}
              <div className="pt-2 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setUserForMobileActions(null)}
                  className="w-full h-11 rounded-2xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 font-semibold text-xs transition-all cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Modal de visualização de autorizações dos alunos para o evento */}
        {viewingAuthEvent && (
          <EventAuthorizationsModal
            isOpen={!!viewingAuthEvent}
            onClose={() => setViewingAuthEvent(null)}
            eventId={viewingAuthEvent.id}
            eventTitle={viewingAuthEvent.title}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
