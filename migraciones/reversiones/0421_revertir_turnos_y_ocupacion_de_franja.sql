-- Reversión de 0421. FRENA (55000) si hay algún turno u ocupación de franja. Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
DO $reversion$
BEGIN
  IF to_regclass('public.turno') IS NULL THEN
    RAISE EXCEPTION '0421 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.turno, public.ocupacion_de_franja IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.turno) OR EXISTS (SELECT 1 FROM public.ocupacion_de_franja) THEN
    RAISE EXCEPTION 'hay turnos cargados: 0421 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  DROP TABLE public.ocupacion_de_franja;
  DROP TABLE public.turno;
  DROP FUNCTION public.turno_verificar_ocupacion();
  DROP FUNCTION public.ocupacion_de_franja_validar();
  DROP FUNCTION public.turno_validar();
  DROP FUNCTION public.recurso_exige_franja();
  DELETE FROM public.migracion WHERE nombre = '0421_turnos_y_ocupacion_de_franja.sql';
END
$reversion$;
