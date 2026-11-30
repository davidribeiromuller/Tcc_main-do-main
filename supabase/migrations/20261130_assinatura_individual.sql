-- Assinatura individual (pessoa física) — separada da assinatura de escola.
--
-- POR QUE OUTRA TABELA
-- --------------------
-- `subscriptions` exige `school_id` NOT NULL: a assinatura ali sempre
-- pertence a uma instituição. Quem entra com e-mail pessoal assina por conta
-- própria, sem escola pagante, então forçar essa linha criaria registros com
-- escola fictícia — e o painel financeiro passaria a somar receita de escola
-- que não existe.
--
-- Aqui cada pessoa tem no máximo uma assinatura. A verificação de quem pode
-- escrever é feita pela Edge Function `billing-api`, com a chave de serviço;
-- o cliente só lê a própria linha.

create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  -- `users.id` é integer neste projeto (não é o uuid do Supabase Auth).
  user_id integer not null references public.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null default 'trialing'
    check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  billing_cycle text not null default 'monthly'
    check (billing_cycle in ('monthly', 'annual')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  provider text not null default 'sandbox',
  provider_subscription_id text,
  last_payment_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Uma assinatura viva por pessoa.
create unique index if not exists user_subscriptions_um_por_pessoa
  on public.user_subscriptions (user_id)
  where status in ('trialing', 'active', 'past_due');

create index if not exists user_subscriptions_status_idx
  on public.user_subscriptions (status);

alter table public.user_subscriptions enable row level security;

-- Ninguém escreve direto do navegador: a chave publicável está no bundle.
revoke all on public.user_subscriptions from anon, authenticated;

create or replace function public.expirar_assinaturas_individuais()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  afetadas integer;
begin
  update public.user_subscriptions
     set status = 'expired',
         updated_at = now()
   where status in ('trialing', 'past_due')
     and coalesce(current_period_end, trial_ends_at) is not null
     and coalesce(current_period_end, trial_ends_at) < now();
  get diagnostics afetadas = row_count;
  return afetadas;
end;
$$;

comment on table public.user_subscriptions is
  'Assinatura de pessoa física (e-mail pessoal). Separada de subscriptions, que é sempre de uma escola.';
