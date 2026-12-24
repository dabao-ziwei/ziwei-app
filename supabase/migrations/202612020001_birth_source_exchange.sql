-- Additive only. Existing charts/engine fields and RLS are untouched.
BEGIN;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS birth_source jsonb;
DO $$ BEGIN
IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.clients'::regclass AND conname='clients_birth_source_envelope') THEN
ALTER TABLE public.clients ADD CONSTRAINT clients_birth_source_envelope
  CHECK (birth_source IS NULL OR (
    jsonb_typeof(birth_source) = 'object' AND
    octet_length(birth_source::text) <= 4096 AND
    birth_source ?& ARRAY['format','version','name','gender','date','time','timeBasis'] AND
    birth_source->>'format' = 'dabao.ziwei.birth' AND
    birth_source->'version' = '1'::jsonb
  ));
END IF;
END $$;
COMMENT ON COLUMN public.clients.birth_source IS
  'Versioned original birth input, including unknown minutes or branch-only time. Numeric birth fields are engine representatives, not inferred original precision.';
COMMIT;
NOTIFY pgrst, 'reload schema';
-- Safe rollback: deploy previous app; leave this nullable column in place to
-- preserve captured provenance. Do not DROP the column or delete existing charts.
