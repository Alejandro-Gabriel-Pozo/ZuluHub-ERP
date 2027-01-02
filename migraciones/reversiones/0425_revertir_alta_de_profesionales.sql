-- Reversión de 0425: quita permisos y políticas; los datos quedan. FRENA (55000) si no está aplicada o si 0431 está aplicada. Una sola transacción, con el dueño de la base.
DO $reversion$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname = 'recurso_de_agenda_app_alta') THEN
    RAISE EXCEPTION '0425 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF has_column_privilege('pedernal_app', 'public.recurso_de_agenda', 'mesa_id', 'INSERT') THEN
    RAISE EXCEPTION '0431 depende de estos permisos: se revierte antes' USING ERRCODE = '55000';
  END IF;
  DROP POLICY recurso_de_agenda_app_alta ON public.recurso_de_agenda;
  DROP POLICY recurso_de_agenda_app_cambiar ON public.recurso_de_agenda;
  REVOKE INSERT (modelo) ON public.recurso FROM pedernal_app;
  REVOKE INSERT (recurso_id, empresa_id, sucursal_id, clase, persona_id, creado_por, dado_de_alta_en) ON public.recurso_de_agenda FROM pedernal_app;
  REVOKE UPDATE (persona_id) ON public.recurso_de_agenda FROM pedernal_app;
  DELETE FROM public.migracion WHERE nombre = '0425_alta_de_profesionales.sql';
END
$reversion$;
