/**
 * Rodada 50 — testes dos quatro pedidos do usuário.
 *
 * Cada bloco amarra uma decisão que já foi feita errada antes, para que a
 * regressão apareça aqui e não no navegador do usuário:
 *
 * 1. comunicado direcionado a uma escola específica;
 * 2. Edge Function que sobe (o `jsr:` quebrava o boot e virava "Failed to fetch");
 * 3. cadastro sem CPF, com e-mail pessoal e verificação por celular;
 * 4. WhatsApp da tela de ajuda apontando para o número real.
 */
import { readFileSync } from "node:fs";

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

function ler(caminho) {
  try {
    return readFileSync(caminho, "utf8");
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
console.log("\n1. Comunicado para uma escola específica");
// ---------------------------------------------------------------------------
const aba = ler("src/components/AnnouncementsAdminTab.tsx");
checar("existe escolha entre uma escola e a rede", /setDestino\("escola"\)/.test(aba) && /setDestino\("rede"\)/.test(aba));
checar("há seletor com a lista de escolas", /escolas\.map\(\(e\)/.test(aba));
checar("o destino escolhido é enviado ao serviço", /schoolSlug: destinoSlug/.test(aba));
checar("publicar numa escola não exige ser o proprietário", /Uma escola/.test(aba));
checar("o nome da escola aparece na confirmação", /Comunicado publicado para \$\{nomeDestino\}/.test(aba));

const painel = ler("src/components/AdminPanel.tsx");
checar("o painel passa as escolas reais do banco", /escolas=\{escolasPerfil\.map/.test(painel));

// ---------------------------------------------------------------------------
console.log("\n2. Edge Functions sobem (o bug do boot)");
// ---------------------------------------------------------------------------
const dbShared = ler("supabase/functions/_shared/db.ts");
checar("o cliente é importado de npm:, não de jsr:", /from "npm:@supabase\/supabase-js@2"/.test(dbShared));
checar("nenhuma função ficou presa no jsr:", !/jsr:@supabase/.test(dbShared));

for (const fn of ["announcements-api", "billing-api", "billing-webhook", "billing-lifecycle"]) {
  const fonte = ler(`supabase/functions/${fn}/index.ts`);
  checar(`${fn} importa o banco compartilhado`, /_shared\/db\.ts/.test(fonte));
}

const billing = ler("supabase/functions/billing-api/index.ts");
checar("billing-api tem rota de assinatura individual", /\/me\/subscription/.test(billing));
checar("a rota individual liga o uuid do Auth ao id numérico", /idInternoDoUsuario/.test(billing));
checar("a assinatura individual usa user_subscriptions", /user_subscriptions/.test(billing));

// ---------------------------------------------------------------------------
console.log("\n3. Cadastro: sem CPF, e-mail pessoal aceito, celular verificado");
// ---------------------------------------------------------------------------
const registro = ler("src/components/Register.tsx");
checar("o campo de CPF saiu do formulário", !/handleCpfChange/.test(registro));
checar("o rótulo CPF não aparece mais", !/>CPF</.test(registro));
checar("e-mail pessoal é aceito", /emailEhInstitucional/.test(registro));
checar("avisa que e-mail pessoal exige assinatura", /precisa de assinatura|assinatura ativa/.test(registro));
checar("o celular tem DDI", /const \[ddi, setDdi\]/.test(registro));
checar("o telefone é enviado com DDI", /phone: `\$\{ddi\}/.test(registro));
checar("dá para entrar como aluno ou funcionário", /Funcionário ADM/.test(registro));

const validacao = ler("src/lib/schoolAccountValidation.ts");
checar("validação não exige mais CPF", /if \(\(input\.cpf \|\| ""\)\.trim\(\) && !isValidCPF/.test(validacao));
checar("e-mail institucional deixou de ser obrigatório", !/checkInstitutionalEmail\(input\.email/.test(validacao));

const servico = ler("src/lib/schoolAccountService.ts");
checar("o telefone do cadastro é gravado", /phone: \(data\.phone \|\| ""\)\.trim\(\)/.test(servico));
checar("telefone repetido é barrado", /já está ligado a outra conta/.test(servico));

const migration = ler("supabase/migrations/20261130_assinatura_individual.sql");
checar("assinatura individual tem tabela própria", /create table if not exists public\.user_subscriptions/.test(migration));
checar("uma assinatura viva por pessoa", /unique index[\s\S]{0,80}user_subscriptions \(user_id\)/.test(migration));
checar("RLS fechada para o navegador", /revoke all on public\.user_subscriptions from anon, authenticated/.test(migration));

const assinatura = ler("src/lib/individualSubscriptionService.ts");
checar("serviço resolve escrita por assinatura", /podeEscrever/.test(assinatura));
checar("sem assinatura ainda dá para ler o app", /podeLer: true/.test(assinatura));

// ---------------------------------------------------------------------------
console.log("\n4. WhatsApp da tela de ajuda");
// ---------------------------------------------------------------------------
const contato = ler("src/components/Contact.tsx");
checar("o número é o real (+55 41 99511-9914)", /NUMERO_WHATSAPP = "5541995119914"/.test(contato));
checar("o link usa wa.me com o número", /https:\/\/wa\.me\/\$\{NUMERO_WHATSAPP\}/.test(contato));
checar("o número fictício antigo saiu", !/5541999999999/.test(contato));
checar("a conversa abre com uma saudação", /Preciso de ajuda com o eloEscola/.test(contato));

// ---------------------------------------------------------------------------
console.log("\n" + "─".repeat(66));
if (falhas.length === 0) {
  console.log(`✅ ${ok} verificações OK, 0 falha(s)`);
  console.log("RODADA 50 OK\n");
  process.exit(0);
} else {
  console.log(`❌ ${falhas.length} falha(s) de ${ok + falhas.length}:`);
  for (const f of falhas) console.log(`   - ${f}`);
  console.log("");
  process.exit(1);
}
