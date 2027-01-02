-- Reversión de 0500. FRENA (55000) si hay grupos o sucursales cargadas en un grupo. Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso no vería las filas de las
-- empresas). Repetirla ya revertida avisa (55000) y no cambia nada. Borra solo la fila de 0500 del registro `migracion`.
DO $reversion$ BEGIN
  IF to_regclass('public.grupo_de_sucursales') IS NULL THEN RAISE EXCEPTION '0500 no está aplicada' USING ERRCODE='55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita un rol que evada RLS' USING ERRCODE='55000'; END IF;
  LOCK TABLE public.grupo_de_sucursales, public.grupo_de_sucursales_miembro IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.grupo_de_sucursales) OR EXISTS (SELECT 1 FROM public.grupo_de_sucursales_miembro) THEN
    RAISE EXCEPTION 'hay grupos de sucursales: 0500 no se revierte sin decisión del dueño' USING ERRCODE='55000'; END IF;
  DROP TABLE public.grupo_de_sucursales_miembro;
  DROP TABLE public.grupo_de_sucursales;
  DROP FUNCTION public.grupo_de_sucursales_validar();
  DROP FUNCTION public.grupo_de_sucursales_miembro_validar();
  DELETE FROM public.migracion WHERE nombre = '0500_grupo_de_sucursales.sql';
END $reversion$;
