-- o worker do gateway consulta pendentes vencidos várias vezes por segundo
create index tickets_pending_due_idx on tickets(gateway_due_at) where status = 'pending';
