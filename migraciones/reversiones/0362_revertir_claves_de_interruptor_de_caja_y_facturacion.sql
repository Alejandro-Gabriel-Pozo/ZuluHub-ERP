-- Reversión de 0362: la política de alta vuelve a la lista de 0322. FRENA si alguna empresa ya cambió una clave posterior: es su decisión y el registro de quién la tomó. Se puede repetir.
-- Todo en UN bloque: la tabla se bloquea ANTES de mirar, así un cambio que se está guardando termina primero (y se ve) o espera y ya no entra.
DO $$
BEGIN
  IF to_regclass('public.interruptor_de_empresa') IS NOT NULL THEN
    LOCK TABLE public.interruptor_de_empresa IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.interruptor_de_empresa WHERE clave <> 'cobro_de_senas') THEN
      RAISE EXCEPTION 'hay cambios hechos por empresas en claves posteriores: 0362 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP POLICY IF EXISTS interruptor_de_empresa_app_alta ON public.interruptor_de_empresa;
    CREATE POLICY interruptor_de_empresa_app_alta ON public.interruptor_de_empresa FOR INSERT TO pedernal_app
      WITH CHECK (empresa_id = (SELECT public.app_empresa_id()) AND public.empresa_operable(empresa_id) AND clave IN ('cobro_de_senas'));
  END IF;
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0362: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0362_claves_de_interruptor_de_caja_y_facturacion.sql';
END
$$;
