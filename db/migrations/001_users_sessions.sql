create table users (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('organizer', 'participant')),
  created_at timestamptz not null default now()
);

create table sessions (
  token text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index sessions_user_idx on sessions(user_id);
