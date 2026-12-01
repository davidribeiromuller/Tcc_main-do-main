/**
 * Rodada 56 — o fácil acesso do dashboard mostra EXEMPLOS, não eventos reais.
 *
 * ## Pedido
 *
 * *"sobre o facil acesso que tem no dashboard, coloque apenas exemplos, nao
 * deixe os eventos reais"*.
 *
 * No eloEscola o dashboard é a tela inicial (`/`): o botão da marca no
 * cabeçalho leva para lá com o `title` "Ir para o Dashboard EloEscola". O
 * "fácil acesso" são os quatro cards grandes: Mural & Avisos, Calendário
 * Letivo, Mapa & Localização e Central SOS.
 *
 * ## O que este teste prova
 *
 * Prova por três caminhos independentes, porque "não tem evento real aqui" é
 * uma afirmação negativa e uma só checagem não a sustenta:
 *
 * 1. **Estrutura** — `WelcomeScreen` não recebe nem usa prop de eventos, e não
 *    importa serviço de eventos. Não existe caminho de dados.
 * 2. **Renderização** — monta a tela passando `events` cheios de eventos falsos
 *    e confere que nenhum título sequer aparece no HTML.
 * 3. **Conteúdo** — cada card exibe exemplos com o selo `EXEMPLO`.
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
dom.window.Element.prototype.scrollTo = function () {};
dom.window.Element.prototype.scrollIntoView = function () {};

const { render, cleanup } = await import("@testing-library/react");
const React = (await import("react")).default;
const { readFileSync } = await import("node:fs");

const WelcomeScreen = (await import("./src/components/WelcomeScreen.tsx")).default;
const EX = await import("./src/lib/exemplosAcessoRapido.ts");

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

console.log("\n1. Não existe caminho de dados entre o banco e os cards\n");

const welcome = ler("./src/components/WelcomeScreen.tsx");
checar("WelcomeScreen não importa serviço de eventos", !/eventsService|eventsApi|fetchEvents|supabase/.test(welcome));
checar("WelcomeScreen não faz fetch/consulta", !/\bfetch\(|\.from\(/.test(welcome));
checar("o componente de exemplo não recebe lista de eventos", /function ExemplosDoCard\(\{ destino \}/.test(welcome));
checar(
  "os exemplos vêm de uma constante local",
  /exemplosDoCard/.test(welcome) && /EXEMPLOS_DE_ACESSO/.test(ler("./src/lib/exemplosAcessoRapido.ts"))
);
checar(
  "o arquivo de exemplos não importa nada do banco",
  !/supabase|fetch\(|Service/.test(ler("./src/lib/exemplosAcessoRapido.ts").replace(/\/\*[\s\S]*?\*\//g, ""))
);

console.log("\n2. Renderização: eventos reais passados como prop NÃO aparecem\n");

/*
  Eventos propositalmente inconfundíveis. Se qualquer um aparecer no HTML da
  tela inicial, o fácil acesso está mostrando dado real.
*/
const EVENTOS_REAIS = [
  { id: 9001, title: "EVENTO-REAL-ALFA-FEIRA-DE-CIENCIAS", location: "Lugar Real Alfa", day: 12, month: 3, year: 2027 },
  { id: 9002, title: "EVENTO-REAL-BETA-REUNIAO-DE-PAIS", location: "Lugar Real Beta", day: 15, month: 4, year: 2027 },
  { id: 9003, title: "EVENTO-REAL-GAMA-FESTIVAL", location: "Lugar Real Gama", day: 20, month: 5, year: 2027 },
];

render(
  React.createElement(WelcomeScreen, {
    onNavigate: () => {},
    currentUser: null,
    events: EVENTOS_REAIS,
  })
);

const html = document.body.innerHTML;
for (const ev of EVENTOS_REAIS) {
  checar(`"${ev.title.slice(0, 28)}..." não aparece na tela`, !html.includes(ev.title));
  checar(`local "${ev.location}" não aparece na tela`, !html.includes(ev.location));
}
checar("nenhum id de evento real vaza para o HTML", !/9001|9002|9003/.test(html));

console.log("\n3. Cada card mostra exemplos com selo explícito\n");

for (const destino of ["feed", "calendar", "map", "sos"]) {
  const exemplos = EX.exemplosDoCard(destino);
  checar(`card "${destino}" tem exemplos cadastrados`, exemplos.length >= 2);
}

checar("o selo EXEMPLO aparece na tela", html.includes(EX.ROTULO_EXEMPLO));
checar(
  `o selo aparece em todos os exemplos renderizados (${(html.match(/EXEMPLO/g) || []).length} ocorrências)`,
  (html.match(/EXEMPLO/g) || []).length >= 8
);
checar(
  "todo exemplo textual começa com o prefixo de exemplo",
  Object.values(EX.EXEMPLOS_DE_ACESSO)
    .flat()
    .every((e) => e.exemplo.startsWith("Exemplo · "))
);
checar(
  "o conteúdo dos exemplos está na tela",
  EX.EXEMPLOS_DE_ACESSO.feed[0].exemplo.replace(/^Exemplo · /, "").slice(0, 20).length > 0 &&
    html.includes("reunião de pais e mestres")
);
checar("destino desconhecido devolve lista vazia (não quebra)", EX.exemplosDoCard("inexistente").length === 0);

console.log("\n4. Os cards continuam funcionando\n");
/*
  Comparação pelo TEXTO, não pelo HTML: o `&` de "Mural & Avisos" é serializado
  como `&amp;` no innerHTML. Conferir no HTML cru daria falso negativo.
*/
const texto = document.body.textContent || "";
for (const rotulo of ["Mural & Avisos", "Calendário Letivo", "Mapa & Localização", "Central SOS & Apoio"]) {
  checar(`card "${rotulo}" continua na tela`, texto.includes(rotulo));
}

cleanup();
console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}\n`);
process.exit(falhas ? 1 : 0);
