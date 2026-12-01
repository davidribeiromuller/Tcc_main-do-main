/**
 * Rodada 55 — a tela vazia e a saída das telas comerciais.
 *
 * ## O bug que este teste existe para impedir
 *
 * O `App.tsx` monta o miolo do app dentro de UMA condição:
 *
 *     {["feed", "schools", ...].includes(activeScreen) && ( <div> ... </div> )}
 *
 * Dentro desse bloco ficam todas as telas, inclusive as comerciais
 * (`plans`, `ia`, `subscription`, `masterFinance`, `schoolPortal`).
 *
 * A lista da condição, porém, só citava as telas escolares. Consequência:
 * navegar para `/planos` trocava `activeScreen` para `"plans"`, a condição
 * dava `false`, NADA era renderizado — tela de fundo vazia — e o toast laranja
 * aparecia porque ele é renderizado fora do bloco.
 *
 * A rodada 53 corrigiu o conteúdo da tela de planos (que também tinha um
 * problema real), mas não podia resolver o sintoma: a página nunca era
 * montada. Duas correções em lugares diferentes, e o usuário continuou vendo
 * a mesma tela duas vezes.
 *
 * ## O que é verificado
 *
 * 1. Toda tela com ramo `activeScreen === "x"` DENTRO do shell precisa estar
 *    na lista de condição do shell. Este é o teste que teria pegado o bug.
 * 2. Cada tela comercial tem uma saída para o dashboard.
 * 3. O botão flutuante de voltar não quebra o caso da introdução.
 * 4. A tela de planos continua com as três ofertas e sem Mercado Pago.
 */
import { readFileSync } from "node:fs";

let falhas = 0;
let total = 0;

function checar(descricao, condicao) {
  total++;
  if (condicao) {
    console.log(`  ✓ ${descricao}`);
  } else {
    falhas++;
    console.log(`  ✗ ${descricao}`);
  }
}

const ler = (caminho) => readFileSync(caminho, "utf8");
const app = ler("./src/App.tsx");

console.log("\n1. O shell do app monta todas as telas que têm ramo dentro dele\n");

/**
 * Localiza a condição do shell e o bloco que ela abre.
 *
 * A condição termina em `.includes(activeScreen) && (`. A partir daí,
 * procuramos o `AnimatePresence` que contém os ramos e lemos até o
 * fechamento do `</AnimatePresence>` mais interno — é onde os ramos vivem.
 */
/*
  A lista do shell agora é MULTILINHA (foi reformatada nesta rodada justamente
  para caber sem espremer) e os ramos de tela começam depois dela. Por isso a
  leitura é por região, não por linha:

  - `indiceShell`: a linha da condição (`... .includes(activeScreen) && (`),
    localizada a partir do `<div className="w-full min-h-[100dvh]`. Esse
    marcador só existe no shell.
  - `blocoShell`: da condição até o rodapé de navegação (`BottomNav`), que
    fecha o shell. É a região onde os ramos de tela são renderizados.
*/
const linhas = app.split("\n");

const indiceContainer = linhas.findIndex((l) => l.includes("min-h-[100dvh] flex flex-col"));
let indiceShell = -1;
for (let i = indiceContainer; i >= 0 && i > indiceContainer - 40; i--) {
  if (!linhas[i] || !linhas[i].includes(".includes(activeScreen)")) continue;
  if (linhas[i].includes("BottomNav")) continue;
  indiceShell = i;
  break;
}
const indiceRodape = linhas.findIndex((l) => l.includes("Bottom Menu Navigation Footer"));
checar("condição do shell encontrada", indiceShell >= 0 && indiceRodape > indiceShell);

/** Lê a lista de telas do shell: do `[` acima até o `]` abaixo da condição. */
let telasShell = [];
if (indiceShell >= 0) {
  let inicio = indiceShell;
  while (inicio >= 0 && !linhas[inicio].includes("[")) inicio--;
  let fim = indiceShell;
  while (fim < linhas.length && !linhas[fim].includes("]")) fim++;
  const bloco = linhas.slice(inicio, fim + 1).join("\n");
  const lista = bloco.slice(bloco.indexOf("["), bloco.indexOf("]") + 1);
  telasShell = [...lista.matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
}

checar(`a lista do shell tem telas (${telasShell.length} encontradas)`, telasShell.length >= 9);

/*
  Ramos de tela DENTRO do shell. Telas como `splash`, `welcome` e `login` têm
  bloco próprio no topo do App (fora do shell) e por isso não são cobradas
  aqui — cobrar seria falso positivo.
*/
const regiaoShell = indiceShell >= 0 && indiceRodape > indiceShell
  ? linhas.slice(indiceShell, indiceRodape).join("\n")
  : "";
const ramos = [...regiaoShell.matchAll(/activeScreen === "([A-Za-z]+)" &&/g)].map((m) => m[1]);
const ramosUnicos = [...new Set(ramos)];
checar(`ramos de tela dentro do shell (${ramosUnicos.length})`, ramosUnicos.length >= 14);

for (const tela of ramosUnicos) {
  checar(`"${tela}" aparece na condição do shell (senão renderiza vazio)`, telasShell.includes(tela));
}

console.log("\n2. As telas comerciais ficam montáveis e navegáveis\n");

/*
  As telas que o usuário estava tentando abrir. A lista é explícita (e não
  "todas as do navigation.ts") porque `splash`, `login` etc. têm blocos
  próprios fora do shell — cobrar isso delas seria falso positivo.
*/
const COMERCIAIS = ["plans", "ia", "subscription", "masterFinance", "schoolPortal"];
for (const tela of COMERCIAIS) {
  checar(`"${tela}" está na lista do shell`, telasShell.includes(tela));
  checar(`"${tela}" tem rota em navigation.ts`, ler("./src/lib/navigation.ts").includes(`"${tela}"`));
}

console.log("\n3. Saída para o dashboard em cada tela sem barra de navegação\n");

const planos = ler("./src/components/PlansAndPricing.tsx");
checar(
  "a tela de planos tem botão explícito de voltar ao dashboard",
  /Voltar ao dashboard/.test(planos) && /onNavigate\("feed"\)/.test(planos)
);
checar("o botão de voltar usa a navegação existente (sem roteador novo)", !/useNavigate|Router/.test(planos));

const botaoVoltar = ler("./src/components/BackToDashboardButton.tsx");
checar(
  "o botão flutuante ganhou a prop de tela livre",
  /telaLivre\??:/.test(botaoVoltar) && /telaLivre/.test(botaoVoltar)
);
checar(
  "o botão flutuante não exige acesso administrativo quando a tela é comercial",
  /if \(!telaLivre && !podeVerDashboard\) return null;/.test(botaoVoltar)
);
checar(
  "o botão continua escondido para visitante na introdução",
  /if \(!naIntroducao && !telaLivre\) return null;/.test(botaoVoltar)
);
checar(
  "App passa a prop telaLivre para as telas comerciais",
  /telaLivre=\{/.test(app) && /"plans", "ia", "subscription", "masterFinance"/.test(app)
);
checar(
  "a introdução continua usando naIntroducao",
  /naIntroducao=\{activeScreen === "welcome"\}/.test(app)
);

console.log("\n4. O que a rodada 53 entregou continua de pé\n");

const individual = ler("./src/lib/individualPlans.ts");
checar("três ofertas individuais (grátis, mensal, anual)", /OFERTAS_INDIVIDUAIS/.test(individual));
checar("Mensal R$ 9,90", /990/.test(individual));
checar("Anual R$ 99,90", /9990/.test(individual));
checar("Mercado Pago fora dos meios de pagamento", !/"mercadopago"/.test(individual));
checar(
  "mas o código de integração do Mercado Pago foi preservado",
  readFileSync("./supabase/functions/_shared/mercadopago.ts", "utf8").length > 100
);
const blocoMeios = individual.slice(
  individual.indexOf("MEIOS_DE_PAGAMENTO"),
  individual.indexOf("MEIOS_DE_PAGAMENTO") + 2500
);
const instituicoes = [...blocoMeios.matchAll(/id: "(santander|inter|picpay|nubank|mercadopago)"/g)].map(
  (m) => m[1]
);
checar(`quatro instituições na lista (${instituicoes.join(", ")})`, instituicoes.length === 4);
checar("as quatro esperadas", ["santander", "inter", "picpay", "nubank"].every((i) => instituicoes.includes(i)));

console.log("\n5. A tela de planos não é condicionada ao banco\n");
checar(
  "a oferta individual vem de constantes, não do catálogo",
  /OFERTAS_INDIVIDUAIS\.map/.test(planos)
);
checar(
  "falha do catálogo institucional é aviso dentro da página",
  /não carregaram agora/.test(planos)
);
checar(
  "a IA é acessível sem assinatura a partir da tela",
  /ACESSAR IA GRATUITAMENTE/.test(planos)
);

console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}\n`);
process.exit(falhas ? 1 : 0);
