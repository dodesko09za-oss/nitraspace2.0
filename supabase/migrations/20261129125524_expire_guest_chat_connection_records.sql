delete from public.nitra_guest_chat_claims
where created_at < now() - interval '12 hours';

select cron.schedule(
  'nitra-guest-chat-claims-retention',
  '*/10 * * * *',
  $cleanup$
    delete from public.nitra_guest_chat_claims
    where created_at < now() - interval '24 hours';
  $cleanup$
);
