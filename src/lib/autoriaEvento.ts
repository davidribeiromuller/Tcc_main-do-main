/**
 * Autoria de evento — "quem adicionou e quando".
 *
 * ## Pedido (rodada 57)
 *
 * *"para o administrador da hierarquia mais alta, em cada evento adicionado,
 * deve aparecer o nome e a conta de quem o adicionou e quando adicionou, mas
 * só para essa categoria da hierarquia, independente se foi um adm mestre que
 * adicionou"*.
 *
 * ## O problema real: os eventos antigos não têm autor gravado
 *
 * A coluna `creator_name`/`creator_email` existe desde a rodada 27 e o
 * `handleAddEvent` passou a preenchê-la. Mas **os eventos criados antes disso**
 * têm só `creator_id` — e vários nem isso (caem no `creator_id` padrão `2`).
 * Medido no banco de produção: todos os eventos existentes estão com
 * `creator_name = NULL` e `creator_email = NULL`.
 *
 * Se a tela mostrasse apenas `creator_name`, o Chefe veria "—" em tudo, que é
 * o mesmo que não ter a informação.
 *
 * ## A resolução, em ordem de confiança
 *
 * 1. **Quem criou** (`creator_name` + `creator_email`) — o dado próprio do
 *    evento, gravado no momento da criação.
 * 2. **Quem autorizou/publicou** (`authorized_by_name` + `_email`) — usado
 *    pelo fluxo de aprovação; quando existe, é a pessoa responsável.
 * 3. **Data de criação** (`created_at`) — sempre existe.
 * 4. Quando o nome não foi gravado, mas há `creator_id`, a lista de usuários
 *    do painel resolve o nome/e-mail pelo id. **Sem usuário correspondente, o
 *    campo volta nulo** — nada de inventar nome, e-mail ou "Diretoria".
 *
 * Tudo aqui é função pura, sem React e sem banco, para poder ser testado e
 * para nunca depender de uma consulta extra na renderização.
 */
import type { Event, User } from "../types.ts";

/** O que a ficha mostra sobre a origem do evento. */
export interface AutoriaDoEvento {
  /** Nome de quem adicionou (nulo quando desconhecido). */
  nome: string | null;
  /** Conta/e-mail de quem adicionou (nulo quando desconhecido). */
  conta: string | null;
  /** Data/hora da criação em ISO (nulo quando o registro não tem a data). */
  criadoEm: string | null;
  /**
   * De onde veio o nome:
   * - `autor`   → campo do próprio evento (`creator_*`);
   * - `aprovador` → quem autorizou a publicação (`authorized_by_*`);
   * - `usuario` → resolvido pelo `creator_id` na lista de usuários;
   * - `usuario_padrao` → idem, mas o id é o `ID_AUTOR_PADRAO` (provável
   *   preenchimento automático, não autoria declarada);
   * - `nenhuma` → nada conhecido.
   *
   * A tela usa isso para explicar a origem sem mentir sobre o dado.
   */
  origemDoNome: "autor" | "aprovador" | "usuario" | "usuario_padrao" | "nenhuma";
}

/**
 * Resolve a autoria de um evento.
 *
 * @param evento      Evento já mapeado (`creatorName`, `creatorEmail`, …).
 * @param usuarios    Lista do painel; serve só para traduzir `creatorId` em
 *                    nome/e-mail quando o evento antigo não gravou o texto.
 */
export function resolverAutoriaDoEvento(
  evento: Pick<
    Event,
    | "creatorId"
    | "creatorName"
    | "creatorEmail"
    | "authorizedByName"
    | "authorizedByEmail"
    | "createdAt"
  >,
  usuarios: Array<Pick<User, "id" | "nome" | "email">> = []
): AutoriaDoEvento {
  const criadoEm = textoOuNulo(evento.createdAt);

  // 1. Autor gravado no próprio evento.
  const nomeAutor = textoOuNulo(evento.creatorName);
  const contaAutor = textoOuNulo(evento.creatorEmail);
  if (nomeAutor || contaAutor) {
    return { nome: nomeAutor, conta: contaAutor, criadoEm, origemDoNome: "autor" };
  }

  // 2. Quem autorizou/publicou (fluxo de aprovação).
  const nomeAprovador = textoOuNulo(evento.authorizedByName);
  const contaAprovador = textoOuNulo(evento.authorizedByEmail);
  if (nomeAprovador || contaAprovador) {
    return {
      nome: nomeAprovador,
      conta: contaAprovador,
      criadoEm,
      origemDoNome: "aprovador",
    };
  }

  // 3. Tradução do id — só para eventos antigos, sem texto gravado.
  if (evento.creatorId != null) {
    const usuario = usuarios.find((u) => Number(u.id) === Number(evento.creatorId));
    if (usuario) {
      const ehPadrao = Number(evento.creatorId) === ID_AUTOR_PADRAO;
      return {
        nome: textoOuNulo(usuario.nome),
        conta: textoOuNulo(usuario.email),
        criadoEm,
        origemDoNome: ehPadrao ? "usuario_padrao" : "usuario",
      };
    }
  }

  // 4. Nada conhecido. Não inventar.
  return { nome: null, conta: null, criadoEm, origemDoNome: "nenhuma" };
}

/**
 * Id usado pelo código como "autor padrão" quando ninguém foi informado.
 *
 * `createEventDirectInSupabase` grava `creator_id: eventData.creatorId || 2`.
 * O id 2 é a conta institucional **Diretoria Helena Wysocki**. Em evento
 * antigo (sem `creator_name`), resolver o id 2 para essa conta mostraria
 * "Diretoria Helena Wysocki" como autora de tudo — inclusive do que foi criado
 * por outra pessoa. Nome errado com cara de dado confiável é pior que campo
 * vazio: o Chefe cobraria a pessoa errada.
 *
 * Por isso o id 2 é tratado como **provável preenchimento automático**: a
 * conta aparece, mas com a ressalva explícita (`ORIGEM_DUVIDA`).
 */
export const ID_AUTOR_PADRAO = 2;

/** Ressalva exibida quando o autor provável veio de preenchimento automático. */
export const NOTA_AUTOR_PADRAO =
  "Conta institucional usada como autor padrão pelo sistema antigo — pode não ser quem realmente criou.";

/** `true` quando há pelo menos nome ou conta para mostrar. */
export function temAutoriaConhecida(autoria: AutoriaDoEvento): boolean {
  return Boolean(autoria.nome || autoria.conta);
}

/**
 * Data e hora em pt-BR.
 *
 * Formatação manual com `getUTC*` de propósito: `new Date("2026-11-27 12:11:13")`
 * (sem `T` nem fuso) é interpretado como hora LOCAL em alguns navegadores e como
 * UTC em outros — o painel mostraria horários diferentes para a mesma linha
 * dependendo do aparelho. Container de build (UTC) × navegador (BRT) é a mesma
 * armadilha, só que em teste. Aqui o valor é lido como o que o banco gravou.
 */
export function formatarCriadoEm(iso: string | null): string {
  if (!iso) return "data não registrada";

  /*
    `2026-11-27 12:11:13` (sem `T`, sem fuso) é tratado como HORA LOCAL pelos
    navegadores modernos — mas o container que gera o build e o teste roda em
    UTC. Se usássemos `getHours()`, o mesmo evento apareceria como 12:11 em um
    lugar e 09:11 em outro. Lendo os componentes em UTC, o horário exibido é
    exatamente o que a coluna `created_at` guardou.
  */
  const data = new Date(iso.replace(" ", "T"));
  if (isNaN(data.getTime())) return "data não registrada";
  const dia = String(data.getUTCDate()).padStart(2, "0");
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0");
  const ano = data.getUTCFullYear();
  const hora = String(data.getUTCHours()).padStart(2, "0");
  const minuto = String(data.getUTCMinutes()).padStart(2, "0");
  return `${dia}/${mes}/${ano} às ${hora}:${minuto}`;
}

/**
 * Linha única "Nome (conta) · 27/11/2026 às 12:11" para caber no card e na
 * tabela. Campo ausente simplesmente não entra — nunca vira "undefined" nem
 * "null" na tela.
 */
export function linhaDeAutoria(autoria: AutoriaDoEvento): string {
  const partes: string[] = [];
  if (autoria.nome) {
    partes.push(autoria.conta ? `${autoria.nome} (${autoria.conta})` : autoria.nome);
  } else if (autoria.conta) {
    partes.push(autoria.conta);
  } else {
    partes.push("Autor não registrado");
  }
  partes.push(formatarCriadoEm(autoria.criadoEm));
  return partes.join(" · ");
}

/**
 * Explicação da origem, para o Chefe saber o que está lendo.
 *
 * `null` quando o nome veio do próprio evento — aí não há o que ressalvar.
 */
export function notaDaOrigem(autoria: AutoriaDoEvento): string | null {
  switch (autoria.origemDoNome) {
    case "aprovador":
      return "Nome de quem autorizou a publicação; o autor não foi gravado neste evento.";
    case "usuario":
      return "Nome recuperado pelo cadastro do autor — evento criado antes do registro de autoria.";
    case "usuario_padrao":
      return NOTA_AUTOR_PADRAO;
    case "nenhuma":
      return "Este evento foi criado antes do registro de autoria e o cadastro do autor não foi encontrado.";
    default:
      // Veio do próprio evento: nada a ressalvar.
      return null;
  }
}

/** Normaliza texto: `""` e espaços viram `null` (evita `""` na tela). */
function textoOuNulo(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor).trim();
  return texto.length > 0 ? texto : null;
}
