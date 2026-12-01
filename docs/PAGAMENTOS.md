# Pagamentos do eloEscola — o que existe e o que falta

Este arquivo responde a uma pergunta só: **se eu escolher "Banco Inter" e
clicar em "Continuar para pagamento", o que acontece de verdade?**

Resposta curta: a contratação é registrada, o acesso **não** é liberado, e
nenhum dinheiro se move. Não há como liberar nada automaticamente enquanto as
credenciais do provedor não estiverem configuradas.

---

## 1. O que está implementado

| Peça | Onde | Estado |
| --- | --- | --- |
| Escolha do plano (individual) | `src/lib/individualPlans.ts` | pronto |
| Etapa de pagamento (4 instituições) | `src/components/PlansAndPricing.tsx` | pronto |
| Registro da contratação | `billing-api` → `POST /me/subscription/start` | pronto |
| Assinatura nasce **sem acesso** | `user_subscriptions.status = 'past_due'` | pronto |
| Liberação apenas por confirmação | webhook → `status = 'active'` | **depende de credencial** |
| Consulta do próprio plano pelo app | `billing-api` → `GET /me/subscription` | pronto |

## 2. O que acontece ao clicar em "Continuar para pagamento"

1. O navegador envia **apenas** `plan_id`, `plano_individual`, `billing_cycle` e
   `meio_pagamento`. **Nunca envia preço** — se enviasse, bastaria editar o
   `body` para pagar R$ 0,01.
2. A Edge Function confere o JWT do Supabase, identifica a pessoa e grava uma
   linha em `user_subscriptions` com `status = 'past_due'`.
3. `past_due` **não libera acesso** (regra em `src/lib/accountAccess.ts`).
4. A resposta diz, com todas as letras, que o pagamento ainda não pode ser
   concluído neste ambiente.
5. O preço fica registrado na auditoria (`platform_audit_logs.metadata`), com
   o valor de `PRECOS_INDIVIDUAIS_CENTS` — calculado no servidor.

## 3. O que falta, item por item

### 3.1 Credencial do Mercado Pago

O secret `MERCADOPAGO_ACCESS_TOKEN` **não existe** no projeto Supabase. Sem ele:

- `billing-api` responde em `/public/diagnostico` com
  `faltando: ["MERCADOPAGO_ACCESS_TOKEN"]`;
- `mercadopago.ts` não chama o provedor (`chamouProvedor: false`);
- não há `init_point`, `ticket_url` nem QR Code para pagar.

**Como resolver:** criar a aplicação no Mercado Pago (Developers → Credenciais),
copiar o *Access Token* de produção e gravar como secret no projeto Supabase.
Nunca no frontend — o token dá poder de criar e consultar cobranças.

### 3.2 Webhook de confirmação

`billing-webhook` existe e valida assinatura HMAC com
`MERCADOPAGO_WEBHOOK_SECRET` (também ausente). É o único caminho previsto para
marcar `active`. Precisa:

1. estar configurada a URL de notificação no painel do Mercado Pago
   (`https://jaoheenjltzzglfncgfq.supabase.co/functions/v1/billing-webhook`);
2. o secret `MERCADOPAGO_WEBHOOK_SECRET` gravado nos dois lados;
3. o webhook gravar `status = 'active'` **e** `current_period_end` no ciclo
   contratado (`monthly` = +1 mês, `annual` = +12 meses).

O código do webhook já está escrito; o que falta é credencial e teste real.

### 3.3 As quatro instituições da tela

Santander, Banco Inter, PicPay e Nubank aparecem como **escolha do usuário**,
não como integrações. **Nenhuma delas tem API integrada neste projeto.**

Escolher uma registra a preferência e a contratação; a cobrança e a confirmação
são **manuais**, feitas pela equipe, até existir integração — e a tela diz isso.

Integrar cada uma exigiria: contrato/credenciamento com a instituição,
credenciais próprias (client id/secret, certificado), API de cobrança e API de
webhook. **Nada disso foi inventado ou simulado.**

### 3.3.1 Por que o Mercado Pago saiu da tela

Pedido do usuário: *"nao consigo a api dele"*. A opção foi removida da lista
em `src/lib/individualPlans.ts`.

O que **não** foi removido: o código de integração
(`supabase/functions/_shared/mercadopago.ts` e `billing-webhook`). Ele continua
no projeto porque também serve o **fluxo institucional** (cobrança de escola),
que não foi alterado. Para trazer a opção de volta basta devolver a entrada na
lista de meios de pagamento e configurar `MERCADOPAGO_ACCESS_TOKEN`; apagar a
integração seria destruir trabalho que volta a ser útil no dia em que a
credencial aparecer.

Efeito prático: **não há mais nenhum caminho de confirmação automática de
pagamento disponível.** Toda liberação de assinatura individual passa a
depender de ação manual no banco (ou de um futuro provedor integrado). Isso é
coerente com a regra de nunca liberar sem pagamento — só deixa o processo mais
lento.

### 3.4 Rotinas de ciclo de vida

`billing-lifecycle` precisa de cron agendado para marcar `past_due` quando o
período vence e `expired` depois da tolerância. Sem cron, uma assinatura
`active` só sai desse estado quando alguém roda a rotina na mão.

## 3.5 O caminho que existe HOJE: liberação manual registrada

Como nenhum meio de pagamento tem confirmação automática, o fluxo real é:

1. A pessoa escolhe o plano, escolhe a instituição e clica em continuar.
2. A assinatura é registrada como `past_due` — **sem acesso**.
3. O pagamento é combinado fora do app (Pix com o suporte,
   `+55 41 995119914`).
4. O proprietário abre **`/master/monetizacao` → aba Individuais** e clica em
   "Liberar / revogar".
5. Ele **precisa escrever a observação** do comprovante (mínimo 5 caracteres).
   Sem isso o botão fica desabilitado — e o servidor também recusa.
6. O servidor grava `status = 'active'`, o fim do período conforme o ciclo
   (mensal = +1 mês, anual = +12 meses) e uma entrada em
   `platform_audit_logs` com: e-mail de quem liberou, horário, observação,
   status anterior, meio escolhido e valor de referência.

**Revogar** não apaga nada: vira `canceled`, o histórico permanece.

### Por que a observação é obrigatória

Sem integração, a observação é a **única prova** de que o dinheiro entrou.
"Liberado porque sim" não responde nada seis meses depois, quando alguém
pergunta por que aquela conta tem acesso pago.

### O que isso NÃO é

Não é pagamento automático, não é integração bancária e não confirma nada
sozinho. É o registro de um pagamento que aconteceu **fora** do app. A regra
"nunca liberar sem pagamento" continua valendo: quem libera atesta o
recebimento.

## 4. Por que não existe mais "teste grátis de 30 dias" para pessoa física

Até a rodada 52, `POST /me/subscription/start` gravava `trialing` por 30 dias.
Como a regra de acesso considera `trialing` dentro do prazo como **liberado**,
um clique em "assinar" — sem nenhum pagamento — dava 30 dias de app completo.

Isso contraria a regra do produto: *"não considerar um simples clique no botão de
contratação como pagamento confirmado"*. Na rodada 53 a assinatura individual
passou a nascer `past_due`.

O teste de 30 dias **continua existindo para instituições** (tabela
`subscriptions`), onde a contratação é da escola, com implantação e negociação.
São coisas diferentes e agora estão separadas.

## 5. Como testar hoje, sem credencial

1. Entrar com conta pessoal sem assinatura → a tela `/planos` mostra os planos.
2. Clicar em "Assinar plano mensal" → escolher uma instituição → "Continuar".
3. Esperado: mensagem de contratação registrada + aviso de que o pagamento não
   pode ser concluído. **A conta continua sem acesso às áreas pagas.**
4. Verificar no banco: existe uma linha em `user_subscriptions` com
   `status = 'past_due'`, `current_period_end` nulo, e `provider` igual à
   instituição escolhida.

Quando o token existir, o passo 3 passa a devolver um link de pagamento real, e
o acesso muda de estado **somente** depois do webhook.
