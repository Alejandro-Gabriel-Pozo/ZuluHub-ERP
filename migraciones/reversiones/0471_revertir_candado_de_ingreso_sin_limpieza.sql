-- Reversión de 0471. FRENA si alguna empresa tiene la limpieza encendida (se quedaría sin el candado). Se puede repetir.
-- Orden inverso: primero 0471 y después 0470.
DO $$
BEGIN
  IF to_regprocedure('public.estadia_exigir_habitacion_lista()') IS NOT NULL THEN
    LOCK TABLE public.interruptor_de_empresa, public.estadia IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
    END IF;
    IF EXISTS (
      SELECT 1 FROM (SELECT DISTINCT ON (empresa_id) encendido FROM public.interruptor_de_empresa
                      WHERE clave = 'limpieza_de_habitaciones' ORDER BY empresa_id, numero DESC) u WHERE u.encendido
    ) THEN
      RAISE EXCEPTION 'hay empresas con la limpieza encendida: 0471 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TRIGGER IF EXISTS estadia_habitacion_lista ON public.estadia;
    DROP FUNCTION public.estadia_exigir_habitacion_lista();
  END IF;
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0471: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0471_candado_de_ingreso_sin_limpieza.sql';
END
$$;
