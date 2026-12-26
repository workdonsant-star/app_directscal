create table app_private.meet_connections (
  organization_id uuid not null,
  user_id uuid not null,
  credential text not null,
  ai_notes boolean not null default false,
  automatic boolean not null default false,
  connected_at timestamptz not null default now(),
  last_attempt timestamptz,
  last_success timestamptz,
  failed boolean not null default false,
  primary key (organization_id,user_id),
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create table app_private.meet_transcripts (
  organization_id uuid not null,
  user_id uuid not null,
  source text not null,
  title text not null,
  started_at timestamptz not null,
  minutes integer not null check (minutes > 0),
  content text not null,
  notes jsonb,
  primary key (organization_id,user_id,source),
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id) on delete cascade
);
create index meet_transcripts_recent on app_private.meet_transcripts(organization_id,user_id,started_at desc);
alter table app_private.meet_connections enable row level security;
alter table app_private.meet_transcripts enable row level security;
revoke all on app_private.meet_connections, app_private.meet_transcripts from public, anon, authenticated;
grant select, insert, update, delete on app_private.meet_connections to service_role;
grant select, insert on app_private.meet_transcripts to service_role;
