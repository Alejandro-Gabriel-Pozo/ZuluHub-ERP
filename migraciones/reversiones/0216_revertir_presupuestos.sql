-- 0216_revertir_presupuestos: quita los presupuestos (`presupuesto`, `presupuesto_seccion`, `presupuesto_renglon` y `contador_de_presupuesto`) y sus disparadores; la base vuelve a como estaba antes.
-- FRENA (55000) si alguna de las cuatro tablas tiene filas: son ofertas hechas a clientes y su numeración, y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0216_revertir_presupuestos.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_presupuestos bigint := 0;
  v_renglones bigint := 0;
  v_secciones bigint := 0;
  v_contadores bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.presupuesto') IS NULL THEN
    RAISE EXCEPTION '0216 no está aplicada (presupuesto no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_presupuestos FROM public.presupuesto;
  SELECT count(*) INTO v_renglones FROM public.presupuesto_renglon;
  SELECT count(*) INTO v_secciones FROM public.presupuesto_seccion;
  SELECT count(*) INTO v_contadores FROM public.contador_de_presupuesto WHERE ultimo > 0;
  IF v_presupuestos > 0 OR v_renglones > 0 OR v_secciones > 0 OR v_contadores > 0 THEN
    RAISE EXCEPTION 'hay datos (% presupuestos, % renglones): no se revierte sin decisión del dueño', v_presupuestos, v_renglones USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER presupuesto_renglon_sin_borrado ON public.presupuesto_renglon;
DROP TRIGGER presupuesto_renglon_sin_truncate ON public.presupuesto_renglon;
DROP TABLE public.presupuesto_renglon;
DROP TRIGGER presupuesto_seccion_sin_borrado ON public.presupuesto_seccion;
DROP TRIGGER presupuesto_seccion_sin_truncate ON public.presupuesto_seccion;
DROP TABLE public.presupuesto_seccion;
DROP TRIGGER presupuesto_sin_borrado ON public.presupuesto;
DROP TRIGGER presupuesto_sin_truncate ON public.presupuesto;
DROP TABLE public.presupuesto;
DROP TRIGGER contador_de_presupuesto_sin_borrado ON public.contador_de_presupuesto;
DROP TRIGGER contador_de_presupuesto_sin_truncate ON public.contador_de_presupuesto;
DROP TABLE public.contador_de_presupuesto;
DROP FUNCTION public.presupuesto_validar_alta();
DROP FUNCTION public.presupuesto_validar_cambio();
DROP FUNCTION public.presupuesto_renglon_validar_alta();
DROP FUNCTION public.presupuesto_seccion_validar_alta();
DROP FUNCTION public.presupuesto_verificar_total();
DROP FUNCTION public.contador_de_presupuesto_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0216_presupuestos.sql';
  END IF;
END
$$;
