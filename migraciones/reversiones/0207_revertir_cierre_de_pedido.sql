-- 0207_revertir_cierre_de_pedido: quita el cierre de pedidos; la base vuelve a como estaba con 0206. FRENA (55000) si `cierre_de_pedido` tiene filas: son cierres decididos por una persona y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0207_revertir_cierre_de_pedido.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0207 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cierre_de_pedido') IS NULL THEN
    RAISE EXCEPTION '0207 no está aplicada (falta cierre_de_pedido)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.cierre_de_pedido;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay pedidos cerrados (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.cierre_de_pedido;
DROP FUNCTION public.cierre_de_pedido_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0207_cierre_de_pedido.sql';
  END IF;
END
$$;
