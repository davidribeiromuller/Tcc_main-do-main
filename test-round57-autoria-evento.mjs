/**
 * Rodada 57 — autoria de evento visível apenas para o Chefe Administrador.
 *
 * ## Pedido
 *
 * *"para o administrador da hierarquia mais alta, em cada evento adicionado,
 * deve aparecer o nome e a conta de quem o adicionou e quando adicionou, mas só
 * para essa categoria da hierarquia, independente se foi um adm mestre que
 * adicionou"*.
 *
 * ## O que este teste cobre
 *
 * A. **Resolução da autoria** (`lib/autoriaEvento.ts`, função pura):
 *    a ordem de confiança entre autor gravado, autorizador e cadastro do
 *    `creator_id`, e o caso dos eventos antigos sem autor gravado.
 * B. **Restrição por categoria** (leitura do código): o bloco de autoria é
 *    condicionado a `isChefe` / `isChefeAdmin`, e o `App` devolve `null` para
 *    quem não é Chefe.
 * C. **Renderização** (jsdom): o card do mural e o detalhe do evento mostram
 *    "Adicionado por", a conta e a data quando recebem a prop — e **não**
 *    mostram nada quando ela é `null`, que é o que recebe o Funcionário ADM.
 * D. **Vazamento**: eventos passados como prop para o mural do aluno não
 *    aparecem com autoria, porque o mural não passa essa prop.
 */
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://exemplo.test/" });
global.window = dom.window;
global.document = dom.window.document;
try {
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
} catch {}
global.HTMLElement = dom.window.HTMLElement;
global.Element = dom.window.Element;
global.Node = dom.window.Node;
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
global.cancelAnimationFrame = clearTimeout;

const { render, cleanup } = await import("@testing-library/react");
const React = (await import("react")).default;
const { readFileSync } = await import("node:fs");

const A = await import("./src/lib/autoriaEvento.ts");
const Card = (await import("./src/components/EventCardMural.tsx")).default;
const Detalhe = (await import("./src/components/EventDetail.tsx")).default;

let falhas = 0;
let total = 0;
function checar(descricao, condicao) {
  total++;
  if (condicao) console.log(`  ✓ ${descricao}`);
  else {
    falhas++;
    console.log(`  ✗ ${descricao}`);
  }
}
const ler = (p) => readFileSync(p, "utf8");

/** Usuários do painel — o id 2 é a conta institucional usada como padrão. */
const USUARIOS = [
  { id: 2, nome: "Diretoria Helena Wysocki", email: "diretoria@helenawysocki.com" },
  { id: 200, nome: "David Ribeiro Muller", email: "davidribeiromuller2009@gmail.com" },
  { id: 819, nome: "JOAO FELIPE LIMA DOS SANTOS", email: "joao.lima.santos12@escola.pr.gov.br" },
];

console.log("\nA. Resolução da autoria (função pura)\n");

const comAutor = A.resolverAutoriaDoEvento(
  {
    creatorId: 819,
    creatorName: "JOAO FELIPE LIMA DOS SANTOS",
    creatorEmail: "joao.lima.santos12@escola.pr.gov.br",
    createdAt: "2026-11-27 12:11:13",
  },
  USUARIOS
);
checar("autor gravado tem prioridade", comAutor.nome === "JOAO FELIPE LIMA DOS SANTOS");
checar("conta vem junto", comAutor.conta === "joao.lima.santos12@escola.pr.gov.br");
checar("origem marcada como autor", comAutor.origemDoNome === "autor");
checar("data formatada em pt-BR", A.formatarCriadoEm(comAutor.criadoEm) === "27/11/2026 às 12:11");

const soAprovador = A.resolverAutoriaDoEvento(
  {
    creatorId: 819,
    creatorName: null,
    creatorEmail: null,
    authorizedByName: "David Ribeiro Muller",
    authorizedByEmail: "davidribeiromuller2009@gmail.com",
    createdAt: "2026-11-14 01:28:09",
  },
  USUARIOS
);
checar("sem autor, usa quem autorizou", soAprovador.nome === "David Ribeiro Muller");
checar("origem marcada como aprovador", soAprovador.origemDoNome === "aprovador");
checar(
  "a tela explica que o autor não foi gravado",
  /autor não foi gravado/i.test(A.notaDaOrigem(soAprovador) || "")
);

const antigo = A.resolverAutoriaDoEvento(
  { creatorId: 819, creatorName: null, creatorEmail: null, createdAt: "2026-11-14 01:27:56" },
  USUARIOS
);
checar("evento antigo resolve o nome pelo cadastro", antigo.nome === "JOAO FELIPE LIMA DOS SANTOS");
checar("origem marcada como usuario", antigo.origemDoNome === "usuario");
checar("há ressalva sobre a recuperação", /recuperado pelo cadastro/i.test(A.notaDaOrigem(antigo) || ""));

const idPadrao = A.resolverAutoriaDoEvento(
  { creatorId: 2, creatorName: null, creatorEmail: null, createdAt: "2026-09-08 01:41:01" },
  USUARIOS
);
checar("id padrão (2) é reconhecido como provável preenchimento automático", idPadrao.origemDoNome === "usuario_padrao");
checar(
  "e recebe ressalva em vez de afirmar autoria",
  /autor padrão pelo sistema antigo/i.test(A.notaDaOrigem(idPadrao) || "")
);
checar("o id do autor padrão não é um número mágico solto", A.ID_AUTOR_PADRAO === 2);

const desconhecido = A.resolverAutoriaDoEvento(
  { creatorId: 12345, creatorName: null, creatorEmail: null, createdAt: null },
  USUARIOS
);
checar("sem cadastro correspondente, nome fica nulo (não inventa)", desconhecido.nome === null);
checar("sem data, criadoEm fica nulo", desconhecido.criadoEm === null);
checar("origem 'nenhuma'", desconhecido.origemDoNome === "nenhuma");
checar("não inventa 'Diretoria' como autor", !/diretoria/i.test(desconhecido.nome || ""));
checar(
  "texto de data ausente é honesto",
  A.formatarCriadoEm(null) === "data não registrada"
);

checar("texto vazio não vira autor", A.resolverAutoriaDoEvento({ creatorName: "   " }).nome === null);

const servicoEventos = ler("./src/lib/eventsService.ts");

console.log("\nA2. Os caminhos de escrita gravam e devolvem o autor\n");

/*
  Rodada 57b — o bug que só apareceu no print do usuário: a tela de autoria
  existia, mas mostrava "Autor não registrado" porque o MAPEADOR não copiava
  `creator_id` para o objeto `Event`. Sem o id, o passo "traduzir o id pelo
  cadastro" nunca rodava.
*/
checar(
  "o mapeador da tabela 'eventos' copia creator_id",
  (servicoEventos.match(/creatorId: row\.creator_id/g) || []).length >= 2
);
checar(
  "o mapeador da tabela 'events' copia creator_id",
  /creatorId: row\.creator_id/.test(servicoEventos)
);

/*
  Rodada 57c — a aba Sugestões publicava por `createEventDirectInSupabase`
  direto, sem passar por `handleAddEvent`, e o evento nascia sem autor.
*/
const sugestoes = ler("./src/lib/eventSuggestionsService.ts");
checar(
  "a publicação por sugestão grava o autor",
  /creatorName: autor\?\.nome \?\? reviewedBy/.test(sugestoes)
);
checar(
  "e também a conta",
  /creatorEmail: autor\?\.email/.test(sugestoes)
);
checar(
  "a aba Sugestões passa o usuário logado",
  // A janela precisa cobrir o bloco de comentário entre a chamada e o objeto.
  /approveEventSuggestion\([\s\S]{0,700}id: currentUser\?\.id/.test(
    ler("./src/components/EventSuggestionsTab.tsx")
  )
);

/*
  O caminho do servidor (Express) tem schema próprio; ele também precisava
  declarar as colunas de autoria, senão `POST /api/events` gravava sem nome.
*/
const schema = ler("./src/db/schema.ts");
checar("schema do servidor declara creator_name", /creatorName: text\('creator_name'\)/.test(schema));
checar("schema do servidor declara creator_email", /creatorEmail: text\('creator_email'\)/.test(schema));
checar(
  "a rota da API envia o nome e a conta do usuário autenticado",
  /creatorName: dbUser\?\.nome/.test(ler("./server.ts"))
);

console.log("\nA3. As DUAS tabelas espelhadas somam autoria (rodada 57d)\n");

/*
  O bug do print: `eventos` é lida primeiro e vence a deduplicação, e a coluna
  de autor dessa tabela vinha vazia. A linha de `events` — com nome, conta e
  `creator_id` — era descartada por ser duplicada.
*/
const { enriquecerAutoria, mapSupabaseEventoToEvent, mapSupabaseEventsTableToEvent } = await import(
  "./src/lib/eventsService.ts"
);

const deEventos = mapSupabaseEventoToEvent({
  id: 26,
  titulo: "Feira de Profissões da PUC-PR",
  local: "PUC-PR",
  data_inicio: "2027-09-25T15:00:00.000Z",
  criado_em: "2026-12-02 00:45:37.479",
  creator_name: null,
  creator_email: null,
});
const deEvents = mapSupabaseEventsTableToEvent({
  id: 32,
  title: "Feira de Profissões da PUC-PR",
  location: "PUC-PR",
  day: 25,
  month: 8,
  year: 2027,
  creator_id: 200,
  creator_name: "David Ribeiro Muller",
  creator_email: "davidribeiromuller2009@gmail.com",
  created_at: "2026-12-02 00:45:37.479",
});

checar("antes do merge, o registro de `eventos` não tem autor", !deEventos.creatorName && !deEventos.creatorId);
enriquecerAutoria(deEventos, deEvents);
checar("o merge traz o nome do espelho", deEventos.creatorName === "David Ribeiro Muller");
checar("o merge traz a conta do espelho", deEventos.creatorEmail === "davidribeiromuller2009@gmail.com");
checar("o merge traz o creator_id (que `eventos` não tem)", deEventos.creatorId === 200);

const autoriaCombinada = A.resolverAutoriaDoEvento(deEventos, [
  { id: 200, nome: "David Ribeiro Muller", email: "davidribeiromuller2009@gmail.com" },
]);
checar("a autoria resolve como declarada, sem ressalva", autoriaCombinada.origemDoNome === "autor");
checar("sem nota de dúvida", A.notaDaOrigem(autoriaCombinada) === null);

// O merge NÃO pode sobrescrever dado já existente.
const alvoPreenchido = mapSupabaseEventsTableToEvent({
  id: 99,
  title: "X",
  location: "Y",
  day: 1,
  month: 0,
  year: 2027,
  creator_id: 819,
  creator_name: "JOAO FELIPE",
  creator_email: "joao@escola.pr.gov.br",
});
enriquecerAutoria(alvoPreenchido, deEvents);
checar("merge não sobrescreve autor já gravado", alvoPreenchido.creatorName === "JOAO FELIPE");
checar("merge não sobrescreve o id já gravado", alvoPreenchido.creatorId === 819);

checar(
  "o insert grava autor na tabela `eventos` (antes ficava vazio)",
  /creator_name: eventData\.creatorName \?\? null/.test(servicoEventos)
);
checar(
  "a leitura combina as duas tabelas",
  (servicoEventos.match(/enriquecerAutoria\(existente, mapped\)/g) || []).length === 2
);

console.log("\nB. A regra de categoria está no código\n");

const app = ler("./src/App.tsx");
const painel = ler("./src/components/AdminPanel.tsx");
const detalhe = ler("./src/components/EventDetail.tsx");
const card = ler("./src/components/EventCardMural.tsx");

checar(
  "App usa isChefeAdmin para liberar a autoria do detalhe",
  /if \(!ev \|\| !isChefeAdmin\(currentUser\)\) return null;/.test(app)
);
checar(
  "o detalhe do evento recebe a autoria pelo helper (regra num lugar só)",
  /autoria=\{autoriaVisivelPara\(selectedEvent\)\}/.test(app)
);
checar(
  "o painel calcula a autoria pela mesma função",
  /resolverAutoriaDoEvento\(ev, usersList \?\? \[\]\)/.test(painel)
);
checar(
  "a coluna da tabela só existe para o Chefe",
  /\{isChefe && \(\s*\n\s*<th[^>]*>Adicionado por<\/th>/.test(painel)
);
checar(
  "o card recebe autoria apenas quando isChefe",
  /autoria=\{\s*\n\s*isChefe\s*\n\s*\?/.test(painel)
);
checar(
  "o mural público não passa autoria ao card",
  !/EventCardMural[\s\S]{0,400}autoria=/.test(ler("./src/components/Feed.tsx"))
);
checar(
  "o card só desenha o bloco quando a prop existe",
  /\{autoria && \(/.test(card)
);
checar(
  "o detalhe só desenha o bloco quando a prop existe",
  /\{autoria && \(/.test(detalhe)
);
checar(
  "não foi criada uma segunda noção de hierarquia (usa permissions.ts)",
  // O import é multilinha (`{ isChefeAdmin, ... } from "../lib/permissions"`),
  // por isso a checagem é pelo módulo, não pela forma exata da linha.
  /from "\.\.\/lib\/permissions"/.test(painel) &&
    !/hierarquiaMaisAlta|superAdmin|isMaster/.test(painel)
);

console.log("\nC. Renderização: com prop mostra, sem prop não mostra\n");

const evento = {
  id: 29,
  title: "Olimpíada Brasileira de Geografia",
  location: "Escola Estadual Helena Wysocki",
  day: 20,
  month: 9,
  year: 2026,
  time: "14:00",
  isPaid: false,
  creatorId: 819,
  creatorName: "JOAO FELIPE LIMA DOS SANTOS",
  creatorEmail: "joao.lima.santos12@escola.pr.gov.br",
  createdAt: "2026-11-27 12:11:13",
};

const autoria = {
  nome: "JOAO FELIPE LIMA DOS SANTOS",
  conta: "joao.lima.santos12@escola.pr.gov.br",
  criadoEm: "27/11/2026 às 12:11",
  nota: null,
};

// --- Card com autoria
let r = render(React.createElement(Card, { event: evento, autoria }));
let texto = document.body.textContent || "";
checar("card mostra 'Adicionado por'", texto.includes("Adicionado por"));
checar("card mostra o nome do autor", texto.includes("JOAO FELIPE LIMA DOS SANTOS"));
checar("card mostra a conta", texto.includes("joao.lima.santos12@escola.pr.gov.br"));
checar("card mostra quando foi adicionado", texto.includes("27/11/2026 às 12:11"));
cleanup();

// --- Card sem autoria (Funcionário ADM / mural do aluno)
render(React.createElement(Card, { event: evento, autoria: null }));
texto = document.body.textContent || "";
checar("sem a prop, o card NÃO mostra 'Adicionado por'", !texto.includes("Adicionado por"));
checar("sem a prop, o card NÃO mostra a conta do autor", !texto.includes("joao.lima.santos12@escola.pr.gov.br"));
checar("o card continua renderizando o evento", texto.includes("Olimpíada Brasileira de Geografia"));
cleanup();

// --- Detalhe com autoria
r = render(
  React.createElement(Detalhe, {
    event: evento,
    currentUser: { id: 200, nome: "David Ribeiro Muller", email: "x@y.com", isAdmin: true },
    onNavigateBack: () => {},
    onDeleteEvent: async () => {},
    isDeleting: false,
    autoria,
  })
);
texto = document.body.textContent || "";
checar("detalhe mostra 'Registro de autoria'", texto.includes("Registro de autoria"));
checar("detalhe mostra o nome", texto.includes("JOAO FELIPE LIMA DOS SANTOS"));
checar("detalhe mostra a conta", texto.includes("joao.lima.santos12@escola.pr.gov.br"));
checar("detalhe mostra a data", texto.includes("27/11/2026 às 12:11"));
checar("detalhe mostra o rótulo 'Quando'", texto.includes("Quando"));
cleanup();

// --- Detalhe sem autoria
render(
  React.createElement(Detalhe, {
    event: evento,
    currentUser: { id: 819, nome: "JOAO", email: "j@e.com", isAdmin: true },
    onNavigateBack: () => {},
    onDeleteEvent: async () => {},
    isDeleting: false,
    autoria: null,
  })
);
texto = document.body.textContent || "";
checar("sem a prop, o detalhe NÃO mostra autoria", !texto.includes("Registro de autoria"));
checar("sem a prop, nem a conta aparece", !texto.includes("joao.lima.santos12@escola.pr.gov.br"));
cleanup();

console.log("\nD. Autoria de um ADM MESTRE também aparece\n");
/*
  O pedido é explícito: "independente se foi um adm mestre que adicionou". O
  bloco não filtra por cargo de quem criou — quem criou aparece igual.
*/
const doChefe = A.resolverAutoriaDoEvento(
  {
    creatorId: 200,
    creatorName: "David Ribeiro Muller",
    creatorEmail: "davidribeiromuller2009@gmail.com",
    createdAt: "2026-11-28 10:00:00",
  },
  USUARIOS
);
checar("evento criado por outro admin tem autoria registrada", doChefe.nome === "David Ribeiro Muller");
checar("sem ressalva, porque é autoria declarada", A.notaDaOrigem(doChefe) === null);
checar(
  "a linha única junta nome, conta e data",
  A.linhaDeAutoria(doChefe) ===
    "David Ribeiro Muller (davidribeiromuller2009@gmail.com) · 28/11/2026 às 10:00"
);

console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}\n`);
process.exit(falhas ? 1 : 0);
