-- 0172_revertir_figuras_del_salon: quita las figuras del salón y sus casillas y el disparador que cruza mesas con figuras; la base vuelve a como estaba con la migración anterior a 0172. FRENA (55000) si alguna de
-- las dos tablas tiene filas: son el rastro del plano de cada sucursal y su historial no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0172_revertir_figuras_del_salon.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0172 del registro `migracion` para poder volver a aplicarla. No toca `mesa` ni `mesa_celda` salvo para quitar el disparador que 0172 les agregó.
DO $$
DECLARE
  v_figuras bigint := 0;
  v_celdas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.figura_de_salon') IS NULL THEN
    RAISE EXCEPTION '0172 no está aplicada (figura_de_salon no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_figuras FROM public.figura_de_salon;
  SELECT count(*) INTO v_celdas FROM public.figura_celda;
  IF v_figuras > 0 OR v_celdas > 0 THEN
    RAISE EXCEPTION 'hay datos (% figuras, % casillas): no se revierte sin decisión del dueño', v_figuras, v_celdas
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- El disparador sobre `mesa_celda` primero (es lo único que 0172 agregó a una tabla existente); después las tablas de la hoja a la raíz, con los disparadores que frenan DELETE y TRUNCATE aun al dueño; después las funciones.
DROP TRIGGER IF EXISTS mesa_celda_no_pisa_figura ON public.mesa_celda;
DROP TRIGGER IF EXISTS figura_celda_sin_borrado ON public.figura_celda;
DROP TRIGGER IF EXISTS figura_celda_sin_truncate ON public.figura_celda;
DROP TABLE public.figura_celda;
DROP TRIGGER IF EXISTS figura_sin_borrado ON public.figura_de_salon;
DROP TRIGGER IF EXISTS figura_sin_truncate ON public.figura_de_salon;
DROP TABLE public.figura_de_salon;
DROP FUNCTION IF EXISTS public.mesa_celda_no_pisa_figura();
DROP FUNCTION IF EXISTS public.plano_clave_de_bloqueo(uuid, uuid);
DROP FUNCTION IF EXISTS public.figura_celda_validar();
DROP FUNCTION IF EXISTS public.figura_celdas_cuadran();
DROP FUNCTION IF EXISTS public.figura_validar_alta();
DROP FUNCTION IF EXISTS public.figura_validar_cambio();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0172_figuras_del_salon.sql';
  END IF;
END
$$;
