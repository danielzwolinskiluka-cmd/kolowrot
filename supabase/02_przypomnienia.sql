-- =====================================================================
--  KOŁOWROT – codzienne przypomnienia (ok. 18:00)
--  Uruchom DOPIERO po wdrożeniu funkcji "powiadomienia" (instrukcja, krok 5).
--
--  ⚠️  Zamień TWOJ-ADRES poniżej na adres swojego projektu, np.
--      https://abcdefghijkl.supabase.co
--      (ten sam, który wpisałeś w pliku config.js)
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'kolowrot-codziennie';

select cron.schedule(
  'kolowrot-codziennie',
  '0 17 * * *',   -- 17:00 UTC = 18:00 zimą / 19:00 latem (czas polski)
  $cron$
  select net.http_post(
    url     := rtrim('TWOJ-ADRES', '/') || '/functions/v1/powiadomienia',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select cron_secret from public.push_config where id = 1)
    ),
    body    := '{"action":"daily"}'::jsonb
  );
  $cron$
);

select 'Gotowe! Przypomnienia będą wysyłane codziennie wieczorem.' as wynik;
