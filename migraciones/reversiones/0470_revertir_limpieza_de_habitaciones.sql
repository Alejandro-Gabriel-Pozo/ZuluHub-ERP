-- Reversión de 0470. FRENA si hay historia de limpieza o si alguna empresa ya tocó la función: es su registro. Se puede repetir.
-- Orden inverso: primero 0471 y después 0470.
-- Todo en UN bloque: las tablas se bloquean ANTES de mirar.
DO $$
BEGIN
  IF to_regclass('public.evento_de_preparacion') IS NOT NULL THEN
    LOCK TABLE public.interruptor_de_empresa, public.recurso, public.evento_de_preparacion IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.evento_de_preparacion)
       OR EXISTS (SELECT 1 FROM public.interruptor_de_empresa WHERE clave = 'limpieza_de_habitaciones') THEN
      RAISE EXCEPTION 'hay limpieza cargada por empresas: 0470 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TRIGGER IF EXISTS interruptor_de_empresa_limpieza ON public.interruptor_de_empresa;
    DROP TRIGGER IF EXISTS recurso_limpieza_alta ON public.recurso;
    DROP TRIGGER IF EXISTS recurso_limpieza_reactivacion ON public.recurso;
    DROP TABLE public.evento_de_preparacion;
    DROP FUNCTION IF EXISTS public.limpieza_al_encender(), public.limpieza_de_habitacion_nueva(), public.evento_de_preparacion_validar_alta(),
      public.anotar_preparacion(uuid, uuid, uuid, text, text, timestamptz), public.estado_de_preparacion(uuid, uuid, timestamptz), public.limpieza_encendida(uuid);
    DROP POLICY IF EXISTS interruptor_de_empresa_app_alta ON public.interruptor_de_empresa;
    CREATE POLICY interruptor_de_empresa_app_alta ON public.interruptor_de_empresa FOR INSERT TO pedernal_app
      WITH CHECK (empresa_id = (SELECT public.app_empresa_id()) AND public.empresa_operable(empresa_id)
        AND clave IN ('cobro_de_senas', 'conteo_ciego', 'facturar_antes_de_cobrar'));
  END IF;
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0470: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0470_limpieza_de_habitaciones.sql';
END
$$;
