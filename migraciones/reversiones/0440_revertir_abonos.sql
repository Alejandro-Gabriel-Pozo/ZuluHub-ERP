-- 0440_revertir_abonos: quita la tabla `abono` y sus disparadores. FRENA (55000) si tiene filas: son compromisos de cobro y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla ya revertida avisa (55000). No quita `btree_gist` ni usa CASCADE.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.abono') IS NULL THEN
    RAISE EXCEPTION '0440 no está aplicada (abono no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.abono IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.abono) THEN
    RAISE EXCEPTION 'hay abonos: 0440 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.abono;
DROP FUNCTION public.abono_validar_alta();
DROP FUNCTION public.abono_validar_cambio();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0440_abonos.sql';
  END IF;
END
$$;
