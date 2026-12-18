-- 0206_revertir_respuestas_de_pedidos: quita las respuestas por correo a los pedidos de pago y la puerta pública de búsqueda por token; la base vuelve a como estaba con 0205. FRENA (55000) si `respuesta_de_pedido` tiene filas: son
-- respuestas de Administración recibidas y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0206_revertir_respuestas_de_pedidos.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0206 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.respuesta_de_pedido') IS NULL THEN
    RAISE EXCEPTION '0206 no está aplicada (falta respuesta_de_pedido)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.respuesta_de_pedido;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay respuestas de pedidos cargadas (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY pedido_publico_por_token ON public.pedido_de_pago;
REVOKE SELECT (id, empresa_id, token_de_respuesta, anula_a) ON public.pedido_de_pago FROM pedernal_publico;
DROP TABLE public.respuesta_de_pedido;
DROP FUNCTION public.respuesta_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0206_respuestas_de_pedidos.sql';
  END IF;
END
$$;
