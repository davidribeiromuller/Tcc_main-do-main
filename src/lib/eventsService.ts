import { getSupabaseClient, isSupabaseConfigured } from "./supabase.ts";
import { Event } from "../types.ts";

/**
 * Converte um registro da tabela 'eventos' (formato padrão Supabase)
 * para a interface Event utilizada pelo frontend.
 */
import { resolveEventCity, classifyEventAsSchool, detectForbiddenContent } from "./eventClassification.ts";

export function mapSupabaseEventoToEvent(row: any): Event {
  let startDate: Date | null = null;
  const rawDate = row.dataInicio || row.data_inicio;
  if (rawDate) {
    startDate = new Date(rawDate);
  }
  if (!startDate || isNaN(startDate.getTime())) {
    startDate = new Date(2026, 7, 15);
  }

  // Obter ano, mês e dia locais/UTC com consistência
  const day = startDate.getDate();
  const month = startDate.getMonth(); // 0-indexed (0 = Jan, 11 = Dec)
  const year = startDate.getFullYear();
  const hours = String(startDate.getHours()).padStart(2, "0");
  const minutes = String(startDate.getMinutes()).padStart(2, "0");
  const time = `${hours}:${minutes}`;

  // Formatar localização amigável
  let locationStr = row.local || row.location || "";
  const endereco = row.endereco;
  const cidade = row.cidade;
  if (endereco && !locationStr.includes(endereco)) {
    locationStr = locationStr ? `${locationStr} • ${endereco}` : endereco;
  }
  if (cidade && !locationStr.includes(cidade)) {
    locationStr = locationStr ? `${locationStr} (${cidade})` : cidade;
  }
  if (!locationStr) {
    locationStr = "Escola Estadual Helena Wysocki";
  }

  // Preço e tipo de evento
  const isPaid = !!(row.precisaPagar ?? row.precisa_pagar ?? row.isPaid ?? row.is_paid);
  const rawValor = row.valor ?? row.price;
  let priceStr: string | null = null;
  if (isPaid) {
    if (typeof rawValor === "string" && rawValor.includes("R$")) {
      priceStr = rawValor;
    } else if (rawValor && parseFloat(String(rawValor)) > 0) {
      priceStr = `R$ ${parseFloat(String(rawValor)).toFixed(2).replace(".", ",")}`;
    } else {
      priceStr = "Pago";
    }
  }

  // Requisitos e público alvo
  let requirements = row.publicoAlvo || row.publico_alvo || row.requirements || "";
  const organizador = row.organizador || row.creatorRole;
  if (organizador && !requirements.includes(organizador)) {
    requirements = requirements ? `${requirements} • Org: ${organizador}` : `Organização: ${organizador}`;
  }
  const vagas = row.vagas;
  if (vagas && !requirements.includes(`${vagas} vagas`)) {
    requirements = requirements ? `${requirements} (${vagas} vagas)` : `${vagas} vagas`;
  }

  const rawId = row.id;
  const numericId = typeof rawId === "number" ? rawId : parseInt(String(rawId), 10) || Math.floor(Math.random() * 9000 + 1000);

  return {
    id: numericId,
    title: row.titulo || row.title || "Evento Escolar",
    location: locationStr,
    day: isNaN(day) ? 15 : day,
    month: isNaN(month) ? 7 : month,
    year: isNaN(year) ? 2026 : year,
    time: time === "00:00" ? "09:00" : time,
    isPaid: isPaid,
    price: priceStr,
    requirements: requirements || null,
    description: row.descricao || row.description || null,
    creatorRole: organizador || "Diretoria Escolar",
    /*
      Rodada 57b — `creator_id` NÃO estava sendo mapeado.

      Consequência: `ev.creatorId` chegava `undefined` no frontend e o passo de
      "traduzir o id pelo cadastro" (a resolução dos eventos antigos, que só têm
      o id e não têm o nome) nunca rodava. A ficha mostrava "Autor não
      registrado" mesmo havendo autor identificável no banco.
    */
    creatorId: row.creator_id ?? row.creatorId ?? null,
    creatorName: row.creator_name || null,
    creatorEmail: row.creator_email || null,
    authorizedByName: row.authorized_by_name || null,
    authorizedByEmail: row.authorized_by_email || null,
    authorizedAt: row.authorized_at || null,
    website: row.linkInscricao || row.link_inscricao || row.website || null,
    image: row.imagem || row.image || "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
    createdAt: row.criadoEm || row.criado_em || row.createdAt || row.created_at || new Date().toISOString(),
    // Classificação preservada na leitura: sem isto os filtros por localidade e
    // por tipo escolar ficavam vazios, pois os campos eram descartados aqui.
    city: resolveEventCity({
      city: row.cidade || row.city,
      location: locationStr,
      address: endereco,
      title: row.titulo || row.title,
    }),
    category: row.categoria || row.category || null,
    schoolName: row.organizador || row.school_name || row.schoolName || null,
    isSchool: classifyEventAsSchool({
      category: row.categoria || row.category,
      title: row.titulo || row.title,
      description: row.descricao || row.description,
      schoolName: row.organizador || row.school_name || row.schoolName,
      location: locationStr,
    }),
    // Coordenadas gravadas pela busca de endereço: o mapa usa direto, em vez
    // de estimar por índice.
    lat: typeof row.lat === "number" ? row.lat : null,
    lng: typeof row.lng === "number" ? row.lng : null,
    isCanceled: row.status === "canceled" || row.status === "cancelado",
  };
}

/**
 * Converte um registro da tabela 'events' (formato secundário/espelho)
 * para a interface Event.
 */
export function mapSupabaseEventsTableToEvent(row: any): Event {
  const isPaid = !!(row.is_paid ?? row.isPaid);
  const rawId = row.id;
  const numericId = typeof rawId === "number" ? rawId : parseInt(String(rawId), 10) || Math.floor(Math.random() * 9000 + 1000);

  const parsedDay = parseInt(String(row.day), 10);
  const parsedMonth = parseInt(String(row.month), 10);
  const parsedYear = parseInt(String(row.year), 10);

  return {
    id: numericId,
    title: row.title || "Evento Escolar",
    location: row.location || "Escola Estadual Helena Wysocki",
    day: !isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31 ? parsedDay : 15,
    month: !isNaN(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11 ? parsedMonth : 7,
    year: !isNaN(parsedYear) && parsedYear >= 2000 ? parsedYear : 2026,
    time: row.time || "09:00",
    isPaid: isPaid,
    price: row.price || null,
    requirements: row.requirements || null,
    description: row.description || null,
    creatorRole: row.creator_role || row.creatorRole || "Diretoria Escolar",
    /** Rodada 57b — mesmo motivo do mapper acima: o id faltava. */
    creatorId: row.creator_id ?? row.creatorId ?? null,
    creatorName: row.creator_name || null,
    creatorEmail: row.creator_email || null,
    authorizedByName: row.authorized_by_name || null,
    authorizedByEmail: row.authorized_by_email || null,
    authorizedAt: row.authorized_at || null,
    website: row.website || null,
    image: row.image || "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
    city: resolveEventCity({
      city: row.city || row.cidade,
      location: row.location,
      title: row.title,
    }),
    category: row.category || row.categoria || null,
    schoolName: row.school_name || row.schoolName || null,
    isSchool: classifyEventAsSchool({
      category: row.category || row.categoria,
      title: row.title,
      description: row.description,
      schoolName: row.school_name || row.schoolName,
      location: row.location,
    }),
    lat: typeof row.lat === "number" ? row.lat : null,
    lng: typeof row.lng === "number" ? row.lng : null,
    isCanceled: row.status === "canceled" || row.status === "cancelado",
  };
}

/**
 * Busca os eventos diretamente do Supabase Client via REST/PostgREST.
 * Realiza a leitura das tabelas 'eventos' e 'events' respeitando unicidade por ID e Título.
 */
/**
 * Copia a autoria ausente de um evento para o outro.
 *
 * ## Rodada 57d — por que isto é necessário
 *
 * O app mantém duas tabelas espelhadas: `eventos` (português, nativa do
 * Supabase) e `events` (inglês, espelho). `fetchEventsDirectFromSupabase` lê as
 * duas e deduplica por id e por título.
 *
 * O problema: `eventos` era lida PRIMEIRO e vencia a deduplicação — e a coluna
 * `creator_name` dessa tabela nunca era preenchida na criação. Resultado: a UI
 * recebia a linha sem autor e mostrava "Autor não registrado", mesmo com a
 * linha de `events` tendo nome, conta e `creator_id` completos.
 *
 * Em vez de inverter a ordem das tabelas (o que mexeria em cidade, categoria e
 * retenção, que também são resolvidos por ali), o duplicado **enriquece** o
 * registro já escolhido: só os campos de autoria que estiverem vazios são
 * preenchidos. O resto continua exatamente como era.
 */
/** Exportada para teste: o merge das duas tabelas não pode regredir. */
export function enriquecerAutoria(alvo: Event, fonte: Event): void {
  if (!alvo.creatorName && fonte.creatorName) alvo.creatorName = fonte.creatorName;
  if (!alvo.creatorEmail && fonte.creatorEmail) alvo.creatorEmail = fonte.creatorEmail;
  // `eventos` não tem coluna `creator_id`; o id vem sempre do espelho.
  if (alvo.creatorId == null && fonte.creatorId != null) alvo.creatorId = fonte.creatorId;
  if (!alvo.creatorRole && fonte.creatorRole) alvo.creatorRole = fonte.creatorRole;
  if (!alvo.authorizedByName && fonte.authorizedByName) alvo.authorizedByName = fonte.authorizedByName;
  if (!alvo.authorizedByEmail && fonte.authorizedByEmail) alvo.authorizedByEmail = fonte.authorizedByEmail;
  if (!alvo.authorizedAt && fonte.authorizedAt) alvo.authorizedAt = fonte.authorizedAt;
}

export async function fetchEventsDirectFromSupabase(): Promise<{ events: Event[]; error: any }> {
  if (!isSupabaseConfigured()) {
    return {
      events: [],
      error: new Error("Supabase não configurado no cliente"),
    };
  }

  const supabase = getSupabaseClient();
  const combined: Event[] = [];
  const seenIds = new Set<number>();
  const seenTitles = new Set<string>();

  let caughtError: any = null;

  // 1. Tabela 'eventos' (tabela nativa Supabase em português)
  try {
    const { data: eventosRows, error: errEventos } = await supabase
      .from("eventos")
      .select("*")
      .order("data_inicio", { ascending: true });

    if (errEventos) {
      console.warn("[SupabaseDirect] Erro na consulta à tabela 'eventos':", errEventos);
      caughtError = errEventos;
    } else if (eventosRows && Array.isArray(eventosRows) && eventosRows.length > 0) {
      for (const row of eventosRows) {
        // Eventos excluídos pela retenção (3 dias) não aparecem mais no app.
        if (row?.is_archived === true || row?.status === "excluido") continue;
        const mapped = mapSupabaseEventoToEvent(row);
        const normTitle = (mapped.title || "").trim().toLowerCase();
        if (!seenIds.has(mapped.id) && !seenTitles.has(normTitle)) {
          seenIds.add(mapped.id);
          seenTitles.add(normTitle);
          combined.push(mapped);
        } else {
          // Duplicado: aproveita a autoria que este registro trouxer.
          const existente = combined.find(
            (e) => e.id === mapped.id || (e.title || "").trim().toLowerCase() === normTitle
          );
          if (existente) enriquecerAutoria(existente, mapped);
        }
      }
    }
  } catch (err) {
    console.warn("[SupabaseDirect] Exceção ao consultar 'eventos':", err);
    caughtError = caughtError || err;
  }

  // 2. Tabela 'events' (tabela em inglês / espelho)
  try {
    const { data: eventsRows, error: errEvents } = await supabase
      .from("events")
      .select("*")
      .order("created_at", { ascending: false });

    if (errEvents) {
      console.warn("[SupabaseDirect] Erro na consulta à tabela 'events':", errEvents);
      if (!caughtError) caughtError = errEvents;
    } else if (eventsRows && Array.isArray(eventsRows) && eventsRows.length > 0) {
      for (const row of eventsRows) {
        // Eventos excluídos pela retenção (3 dias) não aparecem mais no app.
        if (row?.is_archived === true || row?.status === "excluido") continue;
        const mapped = mapSupabaseEventsTableToEvent(row);
        const normTitle = (mapped.title || "").trim().toLowerCase();
        if (!seenIds.has(mapped.id) && !seenTitles.has(normTitle)) {
          seenIds.add(mapped.id);
          seenTitles.add(normTitle);
          combined.push(mapped);
        } else {
          /*
            ESTE é o caso que importava (rodada 57d): o evento já entrou pela
            tabela `eventos`, que não guarda autor. Aqui ele recebe
            `creator_name`, `creator_email` e `creator_id` do espelho.
          */
          const existente = combined.find(
            (e) => e.id === mapped.id || (e.title || "").trim().toLowerCase() === normTitle
          );
          if (existente) enriquecerAutoria(existente, mapped);
        }
      }
    }
  } catch (err) {
    console.warn("[SupabaseDirect] Exceção ao consultar 'events':", err);
    if (!caughtError) caughtError = err;
  }

  return {
    events: combined,
    error: combined.length > 0 ? null : caughtError,
  };
}

/**
 * Cria um novo evento diretamente no Supabase.
 * Salva na tabela 'eventos' e 'events' para garantir compatibilidade total.
 */
export async function createEventDirectInSupabase(eventData: {
  title: string;
  location: string;
  day: number;
  month: number;
  year: number;
  time: string;
  isPaid: boolean;
  price?: string | null;
  requirements?: string | null;
  website?: string | null;
  image?: string;
  creatorId?: number;
  /** Nome de quem está criando — mostrado para o administrador. */
  creatorName?: string | null;
  creatorEmail?: string | null;
  /** Quem autorizou a publicação (quando houver aprovação). */
  authorizedByName?: string | null;
  authorizedByEmail?: string | null;
  /** Campos extras usados ao aplicar uma sugestão da IA. */
  description?: string | null;
  category?: string | null;
  city?: string | null;
  schoolName?: string | null;
  /** Coordenadas resolvidas pela busca de endereço (geocoding). */
  lat?: number | null;
  lng?: number | null;
}): Promise<{ success: boolean; event: Event | null; error: any }> {
  if (!isSupabaseConfigured()) {
    return { success: false, event: null, error: new Error("Supabase não configurado") };
  }

  const supabase = getSupabaseClient();

  // Conteúdo proibido (balada, rave, festa, show) é barrado na origem.
  const conteudo = detectForbiddenContent({
    title: eventData.title,
    description: eventData.description,
    category: eventData.category,
    requirements: eventData.requirements,
  });
  if (conteudo.proibido) {
    return {
      success: false,
      event: null,
      error: new Error(conteudo.motivo || "Conteúdo não permitido."),
    };
  }

  // Classificação resolvida na escrita: cidade inferida do local/título e tipo
  // escolar derivado dos marcadores do evento.
  const cidadeResolvida = resolveEventCity({
    city: eventData.city,
    location: eventData.location,
    title: eventData.title,
  });
  const ehEscolar = classifyEventAsSchool({
    category: eventData.category,
    title: eventData.title,
    description: eventData.description,
    schoolName: eventData.schoolName,
    location: eventData.location,
  });

  // Calcular timestamp data_inicio
  const day = Number(eventData.day) || 1;
  const month = Number(eventData.month) || 0;
  const year = Number(eventData.year) || 2026;
  const [hours, minutes] = (eventData.time || "14:00").split(":").map(Number);
  const eventDate = new Date(year, month, day, isNaN(hours) ? 14 : hours, isNaN(minutes) ? 0 : minutes);
  const dataInicioIso = eventDate.toISOString();

  let createdEvent: Event | null = null;
  let lastError: any = null;

  // 1. Tentar salvar em 'events'
  try {
    const rowEvents: Record<string, any> = {
      title: eventData.title,
      location: eventData.location,
      day: day,
      month: month,
      year: year,
      time: eventData.time || "14:00",
      is_paid: !!eventData.isPaid,
      price: eventData.price || null,
      requirements: eventData.requirements || null,
      website: eventData.website || null,
      image: eventData.image || "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
      creator_id: eventData.creatorId || 2,
      creator_name: eventData.creatorName ?? null,
      creator_email: eventData.creatorEmail ?? null,
      authorized_by_name: eventData.authorizedByName ?? null,
      authorized_by_email: eventData.authorizedByEmail ?? null,
      authorized_at: eventData.authorizedByName ? new Date().toISOString() : null,
      created_at: new Date().toISOString(),
      // Coordenadas resolvidas pela busca de endereço. Antes não existiam na
      // tabela e o mapa precisava estimar a posição de cada evento.
      lat: typeof eventData.lat === "number" ? eventData.lat : null,
      lng: typeof eventData.lng === "number" ? eventData.lng : null,
    };

    const { data, error } = await supabase.from("events").insert([rowEvents]).select();
    if (!error && data && data.length > 0) {
      createdEvent = mapSupabaseEventsTableToEvent(data[0]);
    } else if (error) {
      lastError = error;
    }
  } catch (err) {
    lastError = err;
  }

  // 2. Tentar salvar em 'eventos'
  try {
    const rowEventos: Record<string, any> = {
      titulo: eventData.title,
      descricao: eventData.description || eventData.requirements || "Evento da comunidade escolar",
      // Nunca assumir cidade por padrão: gravar só o que foi informado ou
      // puder ser inferido do local/título (ver eventClassification.ts).
      cidade: cidadeResolvida,
      categoria: eventData.category || (ehEscolar ? "Escolar" : "Aberto ao público"),
      local: eventData.location,
      endereco: eventData.location,
      data_inicio: dataInicioIso,
      data_fim: dataInicioIso,
      organizador: eventData.schoolName || "Diretoria Helena Wysocki",
      publico_alvo: eventData.requirements || "Comunidade Escolar",
      precisa_pagar: !!eventData.isPaid,
      valor: eventData.price ? parseFloat(eventData.price.replace(/[^\d.,]/g, "").replace(",", ".")) || 0 : 0,
      inscricoes_abertas: true,
      link_inscricao: eventData.website || null,
      imagem: eventData.image || "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
      criado_em: new Date().toISOString(),
      /*
        Rodada 57d — a tabela `eventos` tem `creator_name`/`creator_email`
        (confirmado no banco) mas o insert nunca as preenchia. Como esta tabela
        é lida ANTES do espelho `events` e vence a deduplicação, o autor se
        perdia na leitura mesmo estando gravado em `events`. `eventos` não tem
        coluna de id do autor: o vínculo continua vindo do espelho, e a
        leitura combina os dois (ver `enriquecerAutoria`).
      */
      creator_name: eventData.creatorName ?? null,
      creator_email: eventData.creatorEmail ?? null,
      authorized_by_name: eventData.authorizedByName ?? null,
      authorized_by_email: eventData.authorizedByEmail ?? null,
      authorized_at: eventData.authorizedByName ? new Date().toISOString() : null,
      lat: typeof eventData.lat === "number" ? eventData.lat : null,
      lng: typeof eventData.lng === "number" ? eventData.lng : null,
    };

    const { data: evData, error: evError } = await supabase.from("eventos").insert([rowEventos]).select();
    if (!evError && evData && evData.length > 0) {
      if (!createdEvent) {
        createdEvent = mapSupabaseEventoToEvent(evData[0]);
      }
    }
  } catch (_) {}

  return {
    success: !!createdEvent,
    event: createdEvent,
    error: createdEvent ? null : lastError,
  };
}

/**
 * Atualiza um evento diretamente no Supabase (em 'events' ou 'eventos').
 */
export async function updateEventDirectInSupabase(
  eventId: number,
  eventData: Partial<Event>
): Promise<{ success: boolean; error: any }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: new Error("Supabase não configurado") };
  }

  const supabase = getSupabaseClient();
  let anySuccess = false;
  let lastError: any = null;

  // Atualizar em 'events'
  try {
    const payloadEvents: Record<string, any> = {};
    if (eventData.title !== undefined) payloadEvents.title = eventData.title;
    if (eventData.location !== undefined) payloadEvents.location = eventData.location;
    if (eventData.day !== undefined) payloadEvents.day = eventData.day;
    if (eventData.month !== undefined) payloadEvents.month = eventData.month;
    if (eventData.year !== undefined) payloadEvents.year = eventData.year;
    if (eventData.time !== undefined) payloadEvents.time = eventData.time;
    if (eventData.isPaid !== undefined) payloadEvents.is_paid = eventData.isPaid;
    if (eventData.price !== undefined) payloadEvents.price = eventData.price;
    if (eventData.requirements !== undefined) payloadEvents.requirements = eventData.requirements;
    if (eventData.website !== undefined) payloadEvents.website = eventData.website;
    if (eventData.image !== undefined) payloadEvents.image = eventData.image;
    if (eventData.lat !== undefined && eventData.lat !== null) payloadEvents.lat = eventData.lat;
    if (eventData.lng !== undefined && eventData.lng !== null) payloadEvents.lng = eventData.lng;

    /**
     * `.select("id")` confirma que a linha foi de fato alterada.
     *
     * Mesmo problema do delete: `UPDATE` que não casa nenhuma linha devolve
     * `error: null`. Sem contar as linhas, a UI dizia "salvo" quando o evento
     * estava na outra tabela e nada havia mudado.
     */
    const { data, error } = await supabase
      .from("events")
      .update(payloadEvents)
      .eq("id", eventId)
      .select("id");
    if (!error && (data?.length ?? 0) > 0) anySuccess = true;
    else if (error) lastError = error;
  } catch (err) {
    lastError = err;
  }

  // Atualizar em 'eventos'
  try {
    const payloadEventos: Record<string, any> = {};
    if (eventData.title !== undefined) payloadEventos.titulo = eventData.title;
    if (eventData.location !== undefined) {
      payloadEventos.local = eventData.location;
      payloadEventos.endereco = eventData.location;
    }
    if (eventData.requirements !== undefined) {
      payloadEventos.descricao = eventData.requirements;
      payloadEventos.publico_alvo = eventData.requirements;
    }
    if (eventData.isPaid !== undefined) payloadEventos.precisa_pagar = eventData.isPaid;
    if (eventData.price !== undefined) {
      payloadEventos.valor = eventData.price
        ? parseFloat(eventData.price.replace(/[^\d.,]/g, "").replace(",", ".")) || 0
        : 0;
    }
    if (eventData.website !== undefined) payloadEventos.link_inscricao = eventData.website;
    if (eventData.image !== undefined) payloadEventos.imagem = eventData.image;
    if (eventData.lat !== undefined && eventData.lat !== null) payloadEventos.lat = eventData.lat;
    if (eventData.lng !== undefined && eventData.lng !== null) payloadEventos.lng = eventData.lng;

    const { data, error } = await supabase
      .from("eventos")
      .update(payloadEventos)
      .eq("id", eventId)
      .select("id");
    if (!error && (data?.length ?? 0) > 0) anySuccess = true;
    else if (error && !lastError) lastError = error;
  } catch (_) {}

  return { success: anySuccess, error: anySuccess ? null : lastError };
}

/**
 * Remove um evento diretamente no Supabase.
 */
export async function deleteEventDirectInSupabase(eventId: number): Promise<{ success: boolean; error: any }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: new Error("Supabase não configurado") };
  }

  const supabase = getSupabaseClient();

  /**
   * Exclui de uma tabela e informa quantas linhas saíram.
   *
   * O bug antigo: a função considerava sucesso quando o PostgREST não devolvia
   * erro. Mas `DELETE` que não casa nenhuma linha **também** não devolve erro —
   * então apagar um id que só existia em `eventos` marcava sucesso em `events`
   * sem ter apagado nada, e a UI anunciava "Evento removido" enquanto o evento
   * continuava na tela. Agora `.select("id")` faz o PostgREST devolver as linhas
   * removidas, e o sucesso depende de ter apagado de fato.
   *
   * As duas tabelas existem em paralelo no banco (`events` e `eventos`), com
   * convenções de coluna diferentes; limpamos as duas e reportamos o total.
   */
  const apagarDe = async (tabela: "events" | "eventos") => {
    try {
      const { data, error } = await supabase
        .from(tabela)
        .delete()
        .eq("id", eventId)
        .select("id");

      if (error) {
        // Tabela ausente/indisponível não deve derrubar a outra tentativa.
        return { removidas: 0, error };
      }
      return { removidas: data?.length ?? 0, error: null };
    } catch (err) {
      return { removidas: 0, error: err };
    }
  };

  const [r1, r2] = await Promise.all([apagarDe("events"), apagarDe("eventos")]);
  const totalRemovidas = r1.removidas + r2.removidas;

  if (totalRemovidas > 0) {
    return { success: true, error: null };
  }

  // Nada foi apagado: devolver o erro real (ou um explícito "não encontrado"),
  // para a UI não anunciar uma exclusão que não aconteceu.
  return {
    success: false,
    error: r1.error || r2.error || new Error(`Nenhum evento com id ${eventId} foi encontrado para excluir.`),
  };
}

/**
 * Cancela um evento — sem apagar.
 *
 * DIFERENÇA PARA `deleteEventDirectInSupabase`
 * --------------------------------------------
 * Excluir remove o evento da existência: quem já tinha se inscrito perde o
 * registro e não descobre o motivo. Cancelar é o oposto: o evento continua
 * visível, marcado como cancelado, com o motivo escrito. Quem se inscreveu
 * precisa saber que não vai acontecer — e por quê.
 *
 * Marcamos `status = 'canceled'` e guardamos o motivo em `requirements`, que é
 * uma coluna de texto livre já existente nas duas tabelas (`events` e
 * `eventos`). Assim não é preciso migration, e o evento continua compatível com
 * tudo que já lê essas tabelas.
 *
 * As duas tabelas são tentadas, como no resto do arquivo: o banco tem `events`
 * e `eventos` em paralelo e um evento pode existir em apenas uma delas.
 */
export async function cancelEventDirectInSupabase(
  eventId: number,
  motivo?: string | null
): Promise<{ success: boolean; error: any }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: new Error("Supabase não configurado") };
  }

  const supabase = getSupabaseClient();
  const motivoLimpo = (motivo || "").trim().slice(0, 500);

  const cancelarEm = async (tabela: "events" | "eventos") => {
    try {
      const payload: Record<string, any> = { status: "canceled" };
      // Preserva o texto de requisitos e anexa o motivo do cancelamento.
      const { data: atual } = await supabase
        .from(tabela)
        .select("id, requirements")
        .eq("id", eventId)
        .maybeSingle();

      if (atual) {
        const anteriores = (atual as any).requirements || "";
        const marcador = motivoLimpo
          ? `CANCELADO: ${motivoLimpo}`
          : "CANCELADO";
        payload.requirements = anteriores ? `${anteriores}\n\n${marcador}` : marcador;
      }

      const { data, error } = await supabase
        .from(tabela)
        .update(payload)
        .eq("id", eventId)
        .select("id");

      if (error) return { alteradas: 0, error };
      return { alteradas: data?.length ?? 0, error: null };
    } catch (err) {
      return { alteradas: 0, error: err };
    }
  };

  const [r1, r2] = await Promise.all([cancelarEm("events"), cancelarEm("eventos")]);
  const total = r1.alteradas + r2.alteradas;

  if (total > 0) {
    return { success: true, error: null };
  }

  return {
    success: false,
    error:
      r1.error ||
      r2.error ||
      new Error(`Nenhum evento com id ${eventId} foi encontrado para cancelar.`),
  };
}

/** Reverte um cancelamento (o evento volta a acontecer). */
export async function reactivateEventDirectInSupabase(
  eventId: number
): Promise<{ success: boolean; error: any }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: new Error("Supabase não configurado") };
  }

  const supabase = getSupabaseClient();

  const reativarEm = async (tabela: "events" | "eventos") => {
    try {
      const { data, error } = await supabase
        .from(tabela)
        .update({ status: "ativo" })
        .eq("id", eventId)
        .select("id");
      if (error) return { alteradas: 0, error };
      return { alteradas: data?.length ?? 0, error: null };
    } catch (err) {
      return { alteradas: 0, error: err };
    }
  };

  const [r1, r2] = await Promise.all([reativarEm("events"), reativarEm("eventos")]);
  if (r1.alteradas + r2.alteradas > 0) return { success: true, error: null };
  return { success: false, error: r1.error || r2.error || new Error("Evento não encontrado.") };
}
