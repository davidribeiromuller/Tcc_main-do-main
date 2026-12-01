/**
 * Rodada 53 — tela de planos, preços, IA gratuita e formas de pagamento.
 *
 * O defeito relatado ("/plans mostra só o fundo e uma notificação laranja")
 * nasceu de a página inteira depender de uma consulta ao banco: quando ela
 * falhava, sobrava apenas o aviso de indisponibilidade. Por isso o primeiro
 * bloco aqui NÃO é uma verificação de código — é renderizar o componente de
 * verdade, no servidor, com o banco inacessível, e exigir que os três planos
 * apareçam. Se um dia a página voltar a depender de dados remotos para existir,
 * este teste reprova.
 */
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

let ok = 0;
const falhas = [];

function checar(descricao, condicao) {
  if (condicao) {
    ok++;
    console.log(`  ✅ ${descricao}`);
  } else {
    falhas.push(descricao);
    console.log(`  ❌ ${descricao}`);
  }
}

const raiz = fileURLToPath(new URL(".", import.meta.url));
const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "el-planos-"));

// ---------------------------------------------------------------------------
// 1. Renderização real, sem banco (o defeito original)
// ---------------------------------------------------------------------------
console.log("\n── 1. A página renderiza os planos SEM banco ─────────────");

let html = "";
try {
  writeFileSync(
    join(dir, "entry.tsx"),
    `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PlansAndPricing from ${JSON.stringify(join(raiz, "src/components/PlansAndPricing.tsx"))};
const html = renderToStaticMarkup(React.createElement(PlansAndPricing, { onNavigate: () => {} }));
process.stdout.write(html);
`
  );
  execFileSync(
    "npx",
    [
      "esbuild",
      join(dir, "entry.tsx"),
      "--bundle",
      "--platform=node",
      "--format=cjs",
      "--jsx=automatic",
      "--loader:.jpg=empty",
      "--loader:.png=empty",
      "--loader:.svg=empty",
      `--outfile=${join(raiz, "smoke-render-tmp.cjs")}`,
      "--log-level=error",
      "--external:react",
      "--external:react-dom",
    ],
    { stdio: "pipe" }
  );
  html = execFileSync("node", [join(raiz, "smoke-render-tmp.cjs")], { encoding: "utf8" });
} catch (e) {
  console.log(`  (falha ao renderizar: ${e.message?.slice(0, 200)})`);
}

checar("a página produz HTML de verdade", html.length > 5000);
checar("o bloco laranja de indisponibilidade não é a página inteira", html.includes("Para você, com e-mail pessoal"));
checar("plano gratuito visível", html.includes("R$ 0,00"));
checar("plano mensal com R$ 9,90", html.includes("R$ 9,90"));
checar("plano anual com R$ 99,90", html.includes("R$ 99,90"));
checar("botão ACESSAR IA GRATUITAMENTE", html.includes("ACESSAR IA GRATUITAMENTE"));
checar("botão ASSINAR PLANO MENSAL", html.includes("ASSINAR PLANO MENSAL"));
checar("botão ASSINAR PLANO ANUAL", html.includes("ASSINAR PLANO ANUAL"));
checar("a IA gratuita é destacada", /sempre grátis|gratuita para todo mundo/i.test(html));
checar(
  "o catálogo institucional continua na página (seção separada)",
  html.includes("Para instituições de ensino")
);

// ---------------------------------------------------------------------------
// 2. Configuração única de preços
// ---------------------------------------------------------------------------
console.log("\n── 2. Preços em um só lugar ─────────────────────────────");

const ofertasSrc = join(dir, "ofertas.mjs");
execFileSync("npx", ["esbuild", "src/lib/individualPlans.ts", "--format=esm", "--platform=neutral", `--outfile=${ofertasSrc}`, "--log-level=error"]);
const P = await import(`file://${ofertasSrc}`);

checar("mensal = 990 centavos", P.PRECOS_INDIVIDUAIS_CENTS.mensal === 990);
checar("anual = 9990 centavos", P.PRECOS_INDIVIDUAIS_CENTS.anual === 9990);
checar("existem exatamente 3 ofertas individuais", P.OFERTAS_INDIVIDUAIS.length === 3);
checar("gratuito custa 0", P.ofertaPorId("gratuito").precoCents === 0);
checar("a oferta gratuita não tem ciclo de cobrança", P.ofertaPorId("gratuito").ciclo === null);
checar("o preço do card vem da constante", P.ofertaPorId("mensal").precoCents === P.PRECOS_INDIVIDUAIS_CENTS.mensal);
checar("o preço anual do card vem da constante", P.ofertaPorId("anual").precoCents === P.PRECOS_INDIVIDUAIS_CENTS.anual);
checar("importância: IA gratuita é constante nomeada", P.IA_SEMPRE_GRATUITA === true);
checar(
  "economia do anual é real (12×mensal − anual)",
  P.PRECOS_INDIVIDUAIS_CENTS.mensal * 12 - P.PRECOS_INDIVIDUAIS_CENTS.anual === 1890
);

// ---------------------------------------------------------------------------
// 3. O preço cobrado no servidor é o mesmo da tela
// ---------------------------------------------------------------------------
console.log("\n── 3. Servidor não confia no preço do cliente ───────────");

const billing = ler("./supabase/functions/billing-api/index.ts");
checar("billing-api tem a mesma tabela de preços", /PRECOS_INDIVIDUAIS_CENTS = \{ mensal: 990, anual: 9990 \}/.test(billing));
checar("o servidor grava o preço, não o cliente", /preco_centavos:/.test(billing));
checar("a contratação nasce como past_due (não libera)", /status: "past_due"/.test(billing));
{
  // O teste de 30 dias continua para INSTITUIÇÃO (tabela `subscriptions`).
  // O que não pode existir é `trialing` na assinatura INDIVIDUAL
  // (`user_subscriptions`), porque isso é o que libera conta pessoal de graça.
  const blocoIndividual = billing.slice(
    billing.indexOf("async function iniciarAssinaturaIndividual"),
    billing.indexOf("async function cancelarAssinaturaIndividual")
  );
  checar(
    "a assinatura individual não nasce em trialing",
    blocoIndividual.length > 0 && !/status: "trialing"/.test(blocoIndividual)
  );
  checar(
    "o teste de 30 dias da instituição foi preservado",
    /school_id: schoolId,[\s\S]{0,300}status: "trialing"/.test(billing)
  );
}
checar("resposta informa que NÃO liberou", /status_liberado: false/.test(billing));
checar(
  "sem provedor, a mensagem diz a verdade em vez de fingir",
  /provedor de pagamentos não está configurado/.test(billing)
);

// ---------------------------------------------------------------------------
// 4. Formas de pagamento
// ---------------------------------------------------------------------------
console.log("\n── 4. Formas de pagamento ───────────────────────────────");

const ids = P.MEIOS_DE_PAGAMENTO.map((m) => m.id);
checar("exatamente 4 opções (Mercado Pago retirado a pedido)", P.MEIOS_DE_PAGAMENTO.length === 4);
checar(
  "Mercado Pago não aparece mais para o usuário",
  !ids.includes("mercadopago") && !P.MEIOS_DE_PAGAMENTO.some((m) => /mercado/i.test(m.nome))
);
for (const [id, nome] of [
  ["santander", "Santander"],
  ["inter", "Banco Inter"],
  ["picpay", "PicPay"],
  ["nubank", "Nubank"],
]) {
  checar(`${nome} presente`, ids.includes(id) && P.MEIOS_DE_PAGAMENTO.some((m) => m.nome === nome));
  checar(`${nome} tem identificação visual própria`, P.MEIOS_DE_PAGAMENTO.find((m) => m.id === id)?.cor?.startsWith("#"));
}
checar(
  "cada opção tem sigla distinta",
  new Set(P.MEIOS_DE_PAGAMENTO.map((m) => m.sigla)).size === 4
);
checar(
  "as cores das marcas são distintas",
  new Set(P.MEIOS_DE_PAGAMENTO.map((m) => m.cor)).size === 4
);
{
  // O código de integração do provedor não pode ter sido apagado: ele continua
  // servindo o fluxo institucional e volta a ser útil se a credencial aparecer.
  checar(
    "a integração do Mercado Pago continua no servidor (só saiu da tela)",
    readFileSync(new URL("./supabase/functions/_shared/mercadopago.ts", import.meta.url), "utf8").length > 500
  );
  checar(
    "o webhook do provedor continua existindo",
    readFileSync(new URL("./supabase/functions/billing-webhook/index.ts", import.meta.url), "utf8").includes("Deno.serve")
  );
}

const checkout = ler("./src/lib/individualCheckout.ts");
checar("a contratação envia só plano e ciclo (nunca preço)", /plan_id: entrada.planIdReferencia/.test(checkout) && !/preco|price_cents|valor/i.test(checkout.split("body: JSON.stringify")[1]?.split("})")[0] || ""));
checar("exige login antes de contratar", /precisaLogin/.test(checkout));
checar("só 'active' conta como liberado", /liberado = statusAssinatura === "active"/.test(checkout));
checar("nenhum acesso é liberado ao só escolher a instituição", /não conclui o pagamento|não libera/i.test(ler("./src/components/PlansAndPricing.tsx")));

// ---------------------------------------------------------------------------
// 5. IA gratuita — visual E validação de permissões
// ---------------------------------------------------------------------------
console.log("\n── 5. IA gratuita em todos os caminhos ──────────────────");

const app = ler("./src/App.tsx");
const nav = ler("./src/lib/navigation.ts");
const chat = ler("./src/components/AIChatAssistant.tsx");

checar("existe rota /ia", /"\/ia": "ia"/.test(nav));
checar("existem apelidos /assistente e /ai", /"\/assistente": "ia"/.test(nav) && /"\/ai": "ia"/.test(nav));
checar("'ia' está na lista de telas livres da guarda", /TELAS_LIVRES[\s\S]{0,600}"ia"/.test(app));
checar("a rota /ia só exige login, nunca assinatura", /daRota === "ia" && !params\.logado/.test(nav));
checar("a tela /ia existe e é renderizada", /activeScreen === "ia"/.test(app));
checar("o chat aceita pedido de abertura externo", /pedidoAbrir/.test(chat));
{
  // O efeito que abre o chat é só `setIsOpen(true)`.
  const efeito = chat.slice(chat.indexOf("if (pedidoAbrir > 0)"), chat.indexOf("if (pedidoAbrir > 0)") + 120);
  checar("abrir a IA é só setIsOpen, sem consulta de permissão", /setIsOpen\(true\)/.test(efeito) && !/assinatura|subscription|plano/i.test(efeito));
}
checar("a página de planos abre a IA pelo mesmo componente", /onAbrirIA/.test(ler("./src/components/PlansAndPricing.tsx")));
checar("nenhuma checagem de plano foi adicionada ao assistente", !/resolverAcessoDoUsuario|assinaturaLiberaAcesso/.test(chat));

// ---------------------------------------------------------------------------
// 6. Proteção das demais funcionalidades (não regrediu)
// ---------------------------------------------------------------------------
console.log("\n── 6. Bloqueio das telas pagas continua ─────────────────");

checar("a guarda de rotas continua existindo", /TELAS_LIVRES/.test(app));
checar("redireciona para planos", /navigateTo\(\s*["']plans["']/.test(app));
checar("telas internas seguem fora das telas livres", !/TELAS_LIVRES[\s\S]{0,300}["']calendar["']/.test(app));
checar("administradores seguem dispensados", /dispensaPlanoPorSerAdministrativo\(currentUser\)/.test(app));

// ---------------------------------------------------------------------------
// 6b. Quem pagou realmente entra (bug encontrado nesta rodada)
// ---------------------------------------------------------------------------
console.log("\n── 6b. Pagante confirmado consegue entrar ─────────────────");

const acesso = ler("./src/lib/accountAccessService.ts");
checar(
  "o gate consulta o servidor, não só a tabela fechada",
  /fetchMySubscription/.test(acesso)
);
checar(
  "o servidor é consultado ANTES da leitura direta",
  acesso.indexOf("fetchMySubscription()") < acesso.indexOf('.from("user_subscriptions")')
);
checar(
  "leitura direta permanece como reserva",
  /Reserva: leitura direta/.test(acesso)
);
checar(
  "RLS não foi afrouxada para o cliente poder ler",
  (() => {
    const mig = ler("./supabase/migrations/20261130_assinatura_individual.sql");
    return /revoke all/i.test(mig) && !/create policy[^;]*user_subscriptions[^;]*for select[^;]*to authenticated/i.test(mig);
  })()
);

// O insert do servidor precisa usar colunas que existem de verdade.
{
  const blocoInsert = billing.slice(
    billing.indexOf("async function iniciarAssinaturaIndividual"),
    billing.indexOf("async function cancelarAssinaturaIndividual")
  );
  checar(
    "o insert da assinatura não usa coluna inexistente (metadata)",
    !/^\\s*metadata:/m.test(blocoInsert)
  );
  checar("o insert grava cancel_at_period_end (coluna NOT NULL)", /cancel_at_period_end: false/.test(blocoInsert));
  checar("a instituição escolhida é registrada", /provider: String\(corpo\?\.meio_pagamento/.test(blocoInsert));
  checar("o detalhe comercial vai para a auditoria", /aguardando_confirmacao: true/.test(blocoInsert));
}

// ---------------------------------------------------------------------------
// 6c. Liberação manual registrada (rodada 54)
// ---------------------------------------------------------------------------
console.log("\n── 6c. Pagamento fora do app, liberação registrada ────────");

{
  const bloco = billing.slice(
    billing.indexOf("async function liberarAssinaturaIndividual"),
    billing.indexOf("async function baixaManual")
  );
  checar("o endpoint exige observação escrita", /observacao\.length < 5/.test(bloco));
  checar("a liberação grava status active", /status: "active"/.test(bloco));
  checar("grava o fim do período conforme o ciclo", /billing_cycle === "annual"/.test(bloco) && /setUTCMonth/.test(bloco));
  checar("registra quem liberou (auditoria)", /actor_email: usuario\.email/.test(bloco));
  checar("registra por que liberou", /motivo: observacao/.test(bloco));
  checar("registra o status anterior", /status_anterior: assinatura\.status/.test(bloco));
  checar("marca a origem como manual", /origem: "manual_sem_integracao"/.test(bloco));
  checar("revogar não apaga nada (vira canceled)", /status: "canceled"/.test(bloco));
  {
    // O bloco /owner/ inteiro é protegido por ehProprietario antes de qualquer
    // rota interna. As duas rotas novas ficam dentro dele.
    const blocoOwner = billing.slice(
      billing.indexOf('if (rota.startsWith("/owner/"))'),
      billing.indexOf('if (rota.startsWith("/owner/"))') + 700
    );
    checar(
      "a rota exige proprietário, não qualquer usuário logado",
      /ehProprietario\(usuario\.email\)/.test(blocoOwner)
    );
    checar(
      "as rotas de liberação ficam dentro do bloco do proprietário",
      blocoOwner.includes("/owner/individual/release") ||
        billing.indexOf('"/owner/individual/release"') >
          billing.indexOf('if (rota.startsWith("/owner/"))') &&
          billing.indexOf('"/owner/individual/release"') < billing.indexOf('if (rota.startsWith("/owner/"))') + 2000
    );
  }
  checar("existe listagem para o painel", /async function listarAssinaturasIndividuais/.test(billing));
}

{
  const painel = ler("./src/components/MasterPanel.tsx");
  checar("o painel tem a aba Individuais", /id: "individuais"/.test(painel));
  checar("o botão de liberar fica bloqueado sem observação", /observacao\.trim\(\)\.length < 5/.test(painel));
  checar("existe aviso de que não há confirmação automática", /Nenhum meio de pagamento da tela tem confirmação automática/.test(painel));
  checar("revogar existe ao lado de liberar", /Revogar acesso/.test(painel));
}

// ---------------------------------------------------------------------------
// 7. Preservação do que já existia
// ---------------------------------------------------------------------------
console.log("\n── 7. Nada foi refeito de propósito ─────────────────────");

const painel = ler("./src/components/AdminPanel.tsx");
checar("filtro Estudantes/Pagantes intacto", /filtroTipoConta/.test(painel) && /"Pagantes"/.test(painel));
checar("cargos administrativos intactos", /Funcionário ADM/.test(painel));
checar(
  "administradores seguem dispensados de plano",
  /dispensaPlanoPorSerAdministrativo/.test(ler("./src/lib/accountAccess.ts"))
);
{
  // Um único ponto de uso no App (o nome aparece também no caminho do import).
  const montagens = ler("./src/App.tsx").match(/<PlansAndPricing/g)?.length ?? 0;
  checar("a página de planos é montada em um único lugar", montagens === 1);
  checar(
    "nenhuma segunda página de planos foi criada",
    !/(PlanosPage|PricingPage|PlansPage|CheckoutPage)/.test(ler("./src/App.tsx"))
  );
}
checar("o catálogo institucional continua vindo do banco", /fetchPlansCatalog/.test(ler("./src/components/PlansAndPricing.tsx")));
checar("login não foi alterado nesta rodada", !/handleGoogleLogin[\s\S]{0,200}pagar/.test(app));

console.log(`\n${ok} verificações ok, ${falhas.length} falha(s)`);
if (falhas.length) {
  console.log("\nFalhas:");
  for (const f of falhas) console.log(` - ${f}`);
  process.exit(1);
}
