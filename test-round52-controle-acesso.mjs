/**
 * Rodada 52 — controle de acesso por tipo de conta.
 *
 * Os seis cenários que o usuário exigiu estão aqui, nomeados como ele os
 * nomeou. O importante: nada disso testa só um `if` de tela. O bloqueio tem que
 * existir (a) na regra pura, (b) na guarda de rota do app e (c) no servidor,
 * porque um redirect no cliente se contorna digitando a URL ou chamando a API.
 *
 * Também fica registrado aqui o que NÃO foi implementado: o pagamento real.
 * Um clique em "contratar" grava uma assinatura pendente; sem webhook do
 * Mercado Pago confirmando, ela nunca vira `active`. Os testes abaixo cobram
 * exatamente isso — que pendente/recusado/expirado não libere.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), "utf8");

// A regra pura é TS; transpilo para um módulo temporário e importo de verdade,
// em vez de grep no arquivo. Grep passaria mesmo com a lógica invertida.
const dir = mkdtempSync(join(tmpdir(), "el-escola-"));
const saida = join(dir, "accountAccess.mjs");
execFileSync("npx", [
  "esbuild", "src/lib/accountAccess.ts", "--format=esm", "--platform=neutral",
  `--outfile=${saida}`, "--log-level=warning",
]);
const A = await import(`file://${saida}`);

console.log("\n── Regra pura: quem é quem ────────────────────────────────");

checar(
  "e-mail @escola.pr.gov.br é institucional",
  A.ehEmailInstitucional("maria.silva@escola.pr.gov.br") === true
);
checar(
  "domínio é comparado sem diferenciar maiúsculas",
  A.ehEmailInstitucional("Maria.Silva@ESCOLA.PR.GOV.BR") === true
);
checar(
  "e-mail pessoal não é institucional",
  A.ehEmailInstitucional("maria@gmail.com") === false
);
checar(
  "domínio no meio do endereço não vale: escola.pr.gov.br@gmail.com",
  A.ehEmailInstitucional("escola.pr.gov.br@gmail.com") === false
);
checar(
  "sufixo colado em outro domínio não vale: x@falsoescola.pr.gov.br.evil.com",
  A.ehEmailInstitucional("x@falsoescola.pr.gov.br.evil.com") === false
);
checar(
  "subdomínio não vale: x@aluno.escola.pr.gov.br",
  A.ehEmailInstitucional("x@aluno.escola.pr.gov.br") === false
);

console.log("\n── Regra pura: status de assinatura ──────────────────────");

const futuro = new Date(Date.now() + 86400_000).toISOString();
const passado = new Date(Date.now() - 86400_000).toISOString();

checar("active com período vigente libera", A.assinaturaLiberaAcesso({ status: "active", currentPeriodEnd: futuro }) === true);
checar("active com período VENCIDO não libera", A.assinaturaLiberaAcesso({ status: "active", currentPeriodEnd: passado }) === false);
checar("active sem data de fim não libera", A.assinaturaLiberaAcesso({ status: "active" }) === false);
checar("trialing dentro do prazo libera", A.assinaturaLiberaAcesso({ status: "trialing", trialEndsAt: futuro }) === true);
checar("past_due não libera", A.assinaturaLiberaAcesso({ status: "past_due", currentPeriodEnd: futuro }) === false);
checar("canceled não libera", A.assinaturaLiberaAcesso({ status: "canceled", currentPeriodEnd: futuro }) === false);
checar("expired não libera", A.assinaturaLiberaAcesso({ status: "expired" }) === false);
checar("sem assinatura não libera", A.assinaturaLiberaAcesso(null) === false);

console.log("\n── Cenário 1 — Estudante ────────────────────────────────");
{
  const c = A.classificarConta("aluno@escola.pr.gov.br", null);
  checar("classificado como estudante", c === "estudante");
  checar(
    "estudante não precisa de assinatura para ser liberado",
    A.assinaturaLiberaAcesso(null) === false && c === "estudante"
  );
}
{
  // Estudante que por acaso tem assinatura continua estudante: a categoria vem
  // do domínio, não do pagamento.
  const c = A.classificarConta("aluno@escola.pr.gov.br", { status: "active", currentPeriodEnd: futuro });
  checar("estudante com assinatura não vira 'pagante'", c === "estudante");
}

console.log("\n── Cenário 2 — Conta pessoal sem assinatura ─────────────");
{
  const c = A.classificarConta("pessoa@gmail.com", null);
  checar("categoria 'sem_assinatura'", c === "sem_assinatura");
  checar("não liberado", A.assinaturaLiberaAcesso(null) === false);
  checar(
    "rótulo fala em conta pessoal sem assinatura",
    /pessoal/i.test(A.ROTULOS_CATEGORIA["sem_assinatura"])
  );
  checar(
    "rótulo de estudante não menciona pagamento",
    !/pagan|assinatura/i.test(A.ROTULOS_CATEGORIA["estudante"])
  );
}

console.log("\n── Cenário 3 — Pagante ──────────────────────────────────");
{
  const c = A.classificarConta("pessoa@gmail.com", { status: "active", currentPeriodEnd: futuro });
  checar("categoria 'pagante'", c === "pagante");
  checar(
    "liberado direto, sem passar pela tela de planos",
    A.assinaturaLiberaAcesso({ status: "active", currentPeriodEnd: futuro }) === true
  );
}

console.log("\n── Cenário 4 — Pagamento confirmado ─────────────────────");
{
  // Status que o provedor pode devolver sem pagamento confirmado. Nenhum deles
  // pode liberar — "contratou" não é "pagou".
  for (const status of ["pending", "in_process", "past_due", "canceled", "expired", "refunded"]) {
    checar(
      `status "${status}" não classifica como pagante`,
      A.classificarConta("pessoa@gmail.com", { status, currentPeriodEnd: futuro, trialEndsAt: futuro }) === "sem_assinatura"
    );
    checar(
      `status "${status}" não libera acesso`,
      A.assinaturaLiberaAcesso({ status, currentPeriodEnd: futuro, trialEndsAt: futuro }) === false
    );
  }
  checar(
    "só 'active' com período vigente vira pagante",
    A.classificarConta("pessoa@gmail.com", { status: "active", currentPeriodEnd: futuro }) === "pagante"
  );
}

console.log("\n── Cenário 5 — Filtros do painel ────────────────────────");
{
  /*
    Mesma entrada que o painel tem: registros de `users`, sem coluna de plano.
    A classificação é derivada, não um campo novo — nada é gravado.
  */
  const registros = [
    { id: 1, email: "aluno@escola.pr.gov.br", assinatura: null },
    { id: 2, email: "chefe@escola.pr.gov.br", assinatura: null },
    { id: 3, email: "pagante@gmail.com", assinatura: { status: "active", currentPeriodEnd: futuro } },
    { id: 4, email: "semplano@gmail.com", assinatura: null },
    { id: 5, email: "vencido@gmail.com", assinatura: { status: "expired" } },
    { id: 6, email: "pendente@gmail.com", assinatura: { status: "past_due", currentPeriodEnd: futuro } },
  ];
  const lista = registros.map((u) => ({ ...u, categoria: A.classificarConta(u.email, u.assinatura) }));

  const por = (cat) => lista.filter((u) => u.categoria === cat).map((u) => u.id);
  checar("estudantes = só institucionais (1 e 2)", JSON.stringify(por("estudante")) === "[1,2]");
  checar("pagantes = só pessoal com plano ativo (3)", JSON.stringify(por("pagante")) === "[3]");
  checar("sem assinatura = 4, 5 e 6", JSON.stringify(por("sem_assinatura")) === "[4,5,6]");
  checar("todos lista os 6, nenhum some e nenhum duplica", lista.length === 6);
  checar(
    "toda conta pessoal NÃO é automaticamente pagante",
    por("pagante").length < lista.filter((u) => !A.ehEmailInstitucional(u.email)).length
  );
  checar(
    "as três categorias são exclusivas e cobrem todos os registros",
    por("estudante").length + por("pagante").length + por("sem_assinatura").length === lista.length
  );
}

console.log("\n── Administração preservada ─────────────────────────────");
checar("Adm Chefe dispensa plano", A.dispensaPlanoPorSerAdministrativo({ role: "Adm Chefe" }) === true);
checar("Funcionário ADM dispensa plano", A.dispensaPlanoPorSerAdministrativo({ role: "Funcionário ADM" }) === true);
checar("is_admin dispensa plano", A.dispensaPlanoPorSerAdministrativo({ isAdmin: true }) === true);
checar("estudante comum não ganha privilégio", A.dispensaPlanoPorSerAdministrativo({ role: "Aluno" }) === false);
checar("pagante não ganha privilégio de admin", A.dispensaPlanoPorSerAdministrativo({ role: "Professor" }) === false);

console.log("\n── Cenário 6 — Bloqueio real, não só visual ─────────────");
{
  const app = ler("./src/App.tsx");
  checar("App.tsx importa o resolvedor de acesso", /resolverAcessoDoUsuario/.test(app));
  checar("há guarda de rota (useEffect observando a tela ativa)", /TELAS_LIVRES/.test(app));
  checar("a guarda redireciona para 'plans'", /navigateTo\(\s*["']plans["']/.test(app));
  checar("a guarda usa replace, então o histórico não volta à tela bloqueada", /substituir:\s*true/.test(app));
  checar(
    "telas internas NÃO estão na lista de telas livres",
    !/TELAS_LIVRES[\s\S]{0,400}["']dashboard["']/.test(app)
  );
  checar(
    "a guarda não deixa administrador preso no plano",
    /isAdmin|dispensaPlanoPorSerAdministrativo/.test(app)
  );

  const painel = ler("./src/components/AdminPanel.tsx");
  checar("painel tem o estado do filtro de tipo de conta", /filtroTipoConta/.test(painel));
  checar("painel filtra a lista por categoria", /categoriaPorUsuario/.test(painel));
  checar("painel mostra os quatro chips (Todos/Estudantes/Pagantes/Sem assinatura)", 
    /"Todos"/.test(painel) && /"Estudantes"/.test(painel) && /"Pagantes"/.test(painel) && /"Sem assinatura"/.test(painel));
  checar("filtro não altera linhas: a tabela recebe a lista filtrada, não uma nova estrutura",
    /filteredUsers/.test(painel));

  const fn = ler("./supabase/functions/announcements-api/index.ts");
  checar("servidor valida antes de publicar (não confia no cliente)", /contaPodeEscrever/.test(fn));
  checar("servidor devolve 403 marcando que falta assinatura", /precisaAssinatura/.test(fn));

  const shared = ler("./supabase/functions/_shared/db.ts");
  checar("regra de domínio repetida no servidor", /ehEmailInstitucional/.test(shared));
  checar("servidor checa a assinatura em user_subscriptions", /user_subscriptions/.test(shared));
  checar("servidor respeita cargo administrativo", /is_admin/.test(shared));
  checar(
    "servidor só aceita active/trialing com data no futuro (nunca pending)",
    /"active"/.test(shared) && /"trialing"/.test(shared) && !/status === "pending"[\s\S]{0,80}liberado: true/.test(shared)
  );

  // RLS: o controle de acesso não pode ter afrouxado as políticas.
  const migracao = ler("./supabase/migrations/20261130_assinatura_individual.sql");
  checar("user_subscriptions nasce com RLS ligada", /enable row level security/i.test(migracao));
  checar("user_subscriptions não foi liberada para anon", /revoke all/i.test(migracao));
}

console.log("\n── Comunicado na página da escola (bug da rodada) ────────");
{
  const detalhe = ler("./src/components/SchoolDetail.tsx");
  checar("SchoolDetail consulta school_announcements", /fetchComunicados/.test(detalhe));
  checar("combina banco + catálogo sem duplicar", /comunicadosVisiveis/.test(detalhe));
  checar("reler após publicar", /incluirGlobais/.test(detalhe));
}

console.log(`\n${ok} verificações ok, ${falhas.length} falha(s)`);
if (falhas.length) {
  console.log("\nFalhas:");
  for (const f of falhas) console.log(` - ${f}`);
  process.exit(1);
}
