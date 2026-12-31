-- Reversión de 0315. FRENA (55000) si se deshizo algo: borrar el registro sería perder quién y cuándo.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Es repetible: con la tabla ya quitada solo borra el renglón.
--
--     BEGIN;
--     \i migraciones/reversiones/0315_revertir_deshacer_de_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0315 del registro `migracion` para poder volver a aplicarla.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.deshacer_de_estadia') IS NOT NULL THEN
    LOCK TABLE public.estadia, public.deshacer_de_estadia IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.deshacer_de_estadia) THEN
      RAISE EXCEPTION 'hay cambios deshechos registrados: 0315 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TRIGGER IF EXISTS estadia_deshacer ON public.estadia;
    DROP TRIGGER IF EXISTS estadia_cambio ON public.estadia;
    CREATE TRIGGER estadia_cambio BEFORE UPDATE ON public.estadia FOR EACH ROW EXECUTE FUNCTION public.estadia_validar_cambio();
    DROP FUNCTION IF EXISTS public.estadia_validar_deshacer();
    DROP TABLE public.deshacer_de_estadia;
    DROP FUNCTION IF EXISTS public.deshacer_de_estadia_validar_alta();
    DROP FUNCTION IF EXISTS public.deshacer_de_estadia_verificar_efecto();
  END IF;
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION 'no está el registro de migraciones' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0315_deshacer_de_estadia.sql';
END
$$;
