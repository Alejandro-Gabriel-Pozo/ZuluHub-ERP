-- 0172_revertir_bloqueos_de_habitacion: quita los bloqueos de habitación y la ocupación de agenda; la base vuelve a como estaba con 0171, la migración anterior. FRENA (55000) si alguna de las dos
-- tablas tiene filas: son el rastro de qué habitación estuvo fuera de venta y por qué, y su historial no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0172_revertir_bloqueos_de_habitacion.sql
--     COMMIT;
--
-- No usa CASCADE. No quita la extensión `btree_gist` (otra tabla puede usarla). Borra solo la fila de 0172 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_bloqueos bigint := 0;
  v_ocupaciones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.bloqueo') IS NULL THEN
    RAISE EXCEPTION '0172 no está aplicada (bloqueo no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_bloqueos FROM public.bloqueo;
  SELECT count(*) INTO v_ocupaciones FROM public.ocupacion_de_agenda;
  IF v_bloqueos > 0 OR v_ocupaciones > 0 THEN
    RAISE EXCEPTION 'hay datos (% bloqueos, % ocupaciones): no se revierte sin decisión del dueño', v_bloqueos, v_ocupaciones
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- De la hoja a la raíz (la ocupación apunta al bloqueo); antes, los disparadores que frenan DELETE y TRUNCATE aun al dueño. Después, sus funciones.
DROP TRIGGER IF EXISTS ocupacion_con_bloqueo ON public.ocupacion_de_agenda;
DROP TRIGGER IF EXISTS ocupacion_sin_borrado ON public.ocupacion_de_agenda;
DROP TRIGGER IF EXISTS ocupacion_sin_truncate ON public.ocupacion_de_agenda;
DROP TABLE public.ocupacion_de_agenda;
DROP TRIGGER IF EXISTS bloqueo_con_ocupacion ON public.bloqueo;
DROP TRIGGER IF EXISTS bloqueo_sin_borrado ON public.bloqueo;
DROP TRIGGER IF EXISTS bloqueo_sin_truncate ON public.bloqueo;
DROP TABLE public.bloqueo;
DROP FUNCTION IF EXISTS public.bloqueo_validar_alta();
DROP FUNCTION IF EXISTS public.bloqueo_validar_cambio();
DROP FUNCTION IF EXISTS public.ocupacion_validar_alta();
DROP FUNCTION IF EXISTS public.ocupacion_validar_cambio();
DROP FUNCTION IF EXISTS public.bloqueo_verificar_ocupacion();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0172_bloqueos_de_habitacion.sql';
  END IF;
END
$$;
