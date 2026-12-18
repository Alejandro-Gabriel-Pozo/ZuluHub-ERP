-- 0208_revertir_autenticidad_de_respuestas: quita la columna `autenticidad` de las respuestas a pedidos de pago; la base vuelve a como estaba con 0207. FRENA (55000) si alguna fila tiene un valor distinto de DESCONOCIDA (el de omisión): es un dato que se perdería y no se descarta sin
-- decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0208_revertir_autenticidad_de_respuestas.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0208 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.respuesta_de_pedido') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.respuesta_de_pedido'::regclass AND attname = 'autenticidad' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0208 no está aplicada (falta respuesta_de_pedido.autenticidad)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.respuesta_de_pedido WHERE autenticidad <> 'DESCONOCIDA';
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay respuestas con autenticidad registrada (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

REVOKE INSERT (autenticidad) ON public.respuesta_de_pedido FROM pedernal_app;
ALTER TABLE public.respuesta_de_pedido DROP COLUMN autenticidad;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0208_autenticidad_de_respuestas.sql';
  END IF;
END
$$;
