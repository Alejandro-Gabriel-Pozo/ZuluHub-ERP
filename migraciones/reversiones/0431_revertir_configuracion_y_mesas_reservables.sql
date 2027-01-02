DO $reversion$
BEGIN
  IF to_regclass('public.configuracion_de_reserva_de_mesa') IS NULL THEN RAISE EXCEPTION '0431 no está aplicada' USING ERRCODE = '55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita evadir RLS' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.configuracion_de_reserva_de_mesa, public.recurso_de_agenda IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.configuracion_de_reserva_de_mesa) OR EXISTS (SELECT 1 FROM public.recurso_de_agenda WHERE clase = 'MESA') THEN
    RAISE EXCEPTION 'hay mesas reservables o configuración cargada: 0431 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  DROP POLICY recurso_de_agenda_app_alta_mesa ON public.recurso_de_agenda;
  -- Los GRANT compartidos se retiran solo si nadie más da de alta recursos por franja.
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.recurso_de_agenda'::regclass AND polcmd = 'a') THEN
    REVOKE INSERT (recurso_id, empresa_id, sucursal_id, clase, mesa_id, creado_por, dado_de_alta_en) ON public.recurso_de_agenda FROM pedernal_app;
    REVOKE INSERT (modelo) ON public.recurso FROM pedernal_app;
  END IF;
  DROP TABLE public.configuracion_de_reserva_de_mesa;
  DELETE FROM public.migracion WHERE nombre = '0431_configuracion_y_mesas_reservables.sql';
END
$reversion$;
