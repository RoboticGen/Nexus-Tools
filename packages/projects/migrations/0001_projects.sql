-- The projects database. Also safe on one that already has these tables.

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  owner text not null, -- Keycloak user id
  app text not null, -- which app the project belongs to, e.g. obo-blocks
  name text not null,
  updated_at timestamptz not null default now()
);

-- A student can't have two projects with the same name in one app.
create unique index if not exists projects_name on projects (owner, app, lower(name));

create table if not exists project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  type text not null, -- e.g. blocks
  name text not null,
  content jsonb not null,
  unique (project_id, type, name)
);
