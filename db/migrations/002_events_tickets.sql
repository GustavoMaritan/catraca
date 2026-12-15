create table events (
  id text primary key,
  organizer_id text not null references users(id),
  name text not null,
  starts_at timestamptz not null,
  venue text not null,
  capacity int not null check (capacity >= 1),
  price_cents int not null check (price_cents > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  cancelled_at timestamptz
);

create index events_organizer_idx on events(organizer_id);
create index events_status_idx on events(status, starts_at);

-- esquema usado por compras (F03), check-in/painel (F05) e cancelamento (F06)
create table tickets (
  id text primary key,
  event_id text not null references events(id),
  code text not null unique,
  user_id text references users(id),
  buyer_email text not null,
  channel text not null check (channel in ('web', 'partner')),
  price_cents int not null check (price_cents > 0),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in boolean not null default false,
  checked_in_at timestamptz,
  card_last4 text,
  gateway_result text check (gateway_result in ('approve', 'decline')),
  gateway_due_at timestamptz,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index tickets_event_status_idx on tickets(event_id, status);
create index tickets_user_idx on tickets(user_id);
