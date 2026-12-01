/**
 * Eventos de EXEMPLO — o "fácil acesso" da tela inicial.
 *
 * ## Pedido (rodada 56)
 *
 * *"sobre o facil acesso que tem no dashboard, coloque apenas exemplos, nao
 * deixe os eventos reais"*.
 *
 * No eloEscola o dashboard é a tela inicial (`/`): é para lá que o botão da
 * marca no cabeçalho leva, com o `title` "Ir para o Dashboard EloEscola". O
 * "fácil acesso" são os quatro cards grandes abaixo do título — Mural &
 * Avisos, Calendário Letivo, Mapa & Localização e Central SOS.
 *
 * ## Por que os exemplos ficam num arquivo separado
 *
 * Nada aqui lê o banco. O conteúdo é constante literal, então é impossível
 * vazar evento real para a vitrine — não existe caminho de dados entre
 * `public.events` e este arquivo. Um evento publicado pela escola, pelo
 * painel administrativo ou pela agenda pessoal **não** aparece nesses cards.
 *
 * ## O que estes textos são (e não são)
 *
 * São **descrições das funcionalidades**, escritas no formato de um evento
 * escolar para o card ficar concreto em vez de abstrato. Os prefixos
 * ("Exemplo · ...") e o selo `EXEMPLO` deixam isso explícito na tela: ninguém
 * deve confundir isto com programação oficial da escola.
 *
 * Se um dia esses cards passarem a mostrar dados reais, o selo precisa sair
 * junto — e aí o caminho tem de ser o feed, com estados de carregamento e
 * erro de verdade, não uma constante.
 */

/** Item exibido no card de fácil acesso. */
export interface ExemploDeAcesso {
  /** Identificador estável, usado como `key` na renderização. */
  id: string;
  /** Rótulo curto do que o card abre. */
  titulo: string;
  /** Texto de exemplo, no formato "o que você encontra ali". */
  exemplo: string;
}

/**
 * Conteúdo de exemplo de cada um dos quatro cards.
 *
 * A chave é o destino do card (`handleCardClick`), não o índice: se a ordem
 * dos cards mudar, o exemplo continua colado ao card certo.
 */
export const EXEMPLOS_DE_ACESSO: Record<string, ExemploDeAcesso[]> = {
  feed: [
    {
      id: "feed-1",
      titulo: "Mural & Avisos",
      exemplo: "Exemplo · Comunicado de reunião de pais e mestres",
    },
    {
      id: "feed-2",
      titulo: "Mural & Avisos",
      exemplo: "Exemplo · Aviso de alteração no horário das aulas",
    },
  ],
  calendar: [
    {
      id: "calendar-1",
      titulo: "Calendário Letivo",
      exemplo: "Exemplo · Feira de ciências do 9º ano",
    },
    {
      id: "calendar-2",
      titulo: "Calendário Letivo",
      exemplo: "Exemplo · Semana cultural e apresentações artísticas",
    },
  ],
  map: [
    {
      id: "map-1",
      titulo: "Mapa & Localização",
      exemplo: "Exemplo · Escola a 1,2 km de você",
    },
    {
      id: "map-2",
      titulo: "Mapa & Localização",
      exemplo: "Exemplo · Evento no Centro de Araucária",
    },
  ],
  sos: [
    {
      id: "sos-1",
      titulo: "Central SOS & Apoio",
      exemplo: "Exemplo · Patrulha Escolar Comunitária",
    },
    {
      id: "sos-2",
      titulo: "Central SOS & Apoio",
      exemplo: "Exemplo · Canais de proteção ao estudante",
    },
  ],
};

/**
 * Selo que acompanha os exemplos.
 *
 * Fica exportado para o teste conferir que a tela **diz** que é exemplo, e
 * para não existir duas grafias do mesmo rótulo.
 */
export const ROTULO_EXEMPLO = "EXEMPLO";

/** Helper tolerante: destino sem exemplos devolve lista vazia, não `undefined`. */
export function exemplosDoCard(destino: string): ExemploDeAcesso[] {
  return EXEMPLOS_DE_ACESSO[destino] ?? [];
}
