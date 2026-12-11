-- 0168_revertir_tipos_de_habitacion_y_habitaciones: quita los tipos de habitación, su capacidad, las habitaciones y la asignación de tipo; la base vuelve a como estaba con 0167, la migración anterior. FRENA (55000) si alguna de las cuatro
-- tablas tiene filas: dos son de solo inserción (son el rastro de la capacidad y del tipo de cada habitación) y su historial no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0168_revertir_tipos_de_habitacion_y_habitaciones.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0168 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_tipos bigint := 0;
  v_capacidades bigint := 0;
  v_habitaciones bigint := 0;
  v_asignaciones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.categoria_de_recurso') IS NULL THEN
    RAISE EXCEPTION '0168 no está aplicada (categoria_de_recurso no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_tipos FROM public.categoria_de_recurso;
  SELECT count(*) INTO v_capacidades FROM public.capacidad_de_categoria;
  SELECT count(*) INTO v_habitaciones FROM public.recurso;
  SELECT count(*) INTO v_asignaciones FROM public.categoria_del_recurso;
  IF v_tipos > 0 OR v_capacidades > 0 OR v_habitaciones > 0 OR v_asignaciones > 0 THEN
    RAISE EXCEPTION 'hay datos (% tipos, % capacidades, % habitaciones, % asignaciones): no se revierte sin decisión del dueño', v_tipos, v_capacidades, v_habitaciones, v_asignaciones
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Las tablas se quitan de las hojas a la raíz (las claves foráneas apuntan hacia arriba); antes, los disparadores que frenan DELETE y TRUNCATE aun al dueño. Después, sus funciones.
DROP TRIGGER IF EXISTS categoria_del_recurso_solo_insercion ON public.categoria_del_recurso;
DROP TRIGGER IF EXISTS categoria_del_recurso_sin_truncate ON public.categoria_del_recurso;
DROP TABLE public.categoria_del_recurso;
DROP TRIGGER IF EXISTS recurso_sin_borrado ON public.recurso;
DROP TRIGGER IF EXISTS recurso_sin_truncate ON public.recurso;
DROP TABLE public.recurso;
DROP TRIGGER IF EXISTS capacidad_solo_insercion ON public.capacidad_de_categoria;
DROP TRIGGER IF EXISTS capacidad_sin_truncate ON public.capacidad_de_categoria;
DROP TABLE public.capacidad_de_categoria;
DROP TRIGGER IF EXISTS categoria_sin_borrado ON public.categoria_de_recurso;
DROP TRIGGER IF EXISTS categoria_sin_truncate ON public.categoria_de_recurso;
DROP TABLE public.categoria_de_recurso;
DROP FUNCTION IF EXISTS public.categoria_validar_alta();
DROP FUNCTION IF EXISTS public.capacidad_validar_alta();
DROP FUNCTION IF EXISTS public.recurso_validar_alta();
DROP FUNCTION IF EXISTS public.categoria_del_recurso_validar_alta();
DROP FUNCTION IF EXISTS public.categoria_validar_cambio();
DROP FUNCTION IF EXISTS public.recurso_validar_cambio();
DROP FUNCTION IF EXISTS public.categoria_verificar_capacidad();
DROP FUNCTION IF EXISTS public.recurso_verificar_tipo();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0168_tipos_de_habitacion_y_habitaciones.sql';
  END IF;
END
$$;
