-- Reversión de 0315. FRENA (55000) si se deshizo algo: borrar el registro sería perder quién y cuándo.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0315_revertir_deshacer_de_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0315 del registro `migracion` para poder volver a aplicarla.
DO $$
BEGIN
  IF to_regclass('public.deshacer_de_estadia') IS NULL THEN
    RAISE EXCEPTION '0315 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.estadia, public.deshacer_de_estadia IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.deshacer_de_estadia) THEN
    RAISE EXCEPTION 'hay cambios deshechos registrados: 0315 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER estadia_deshacer ON public.estadia;
DROP TRIGGER estadia_cambio ON public.estadia;
CREATE TRIGGER estadia_cambio BEFORE UPDATE ON public.estadia FOR EACH ROW EXECUTE FUNCTION public.estadia_validar_cambio();
DROP FUNCTION public.estadia_validar_deshacer();
DROP TABLE public.deshacer_de_estadia;
DROP FUNCTION public.deshacer_de_estadia_validar_alta();
DROP FUNCTION public.deshacer_de_estadia_verificar_efecto();
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0315_deshacer_de_estadia.sql';
  END IF;
END
$$;
