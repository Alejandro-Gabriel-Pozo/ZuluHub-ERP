-- 0196_revertir_pedidos_de_pago: quita los pedidos de pago (destinatario, pedido, sus líneas, sus archivos y los envíos); la base vuelve a como estaba con 0195. FRENA (55000) si alguna de las cinco tablas
-- tiene filas: son pedidos de plata enviados a Administración y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0196_revertir_pedidos_de_pago.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0196 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.pedido_de_pago') IS NULL OR to_regclass('public.pedido_de_pago_factura') IS NULL OR to_regclass('public.pedido_de_pago_archivo') IS NULL
     OR to_regclass('public.envio_de_pedido') IS NULL OR to_regclass('public.destinatario_de_pedidos') IS NULL THEN
    RAISE EXCEPTION '0196 no está aplicada (faltan sus tablas)' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM public.pedido_de_pago) + (SELECT count(*) FROM public.pedido_de_pago_factura) + (SELECT count(*) FROM public.pedido_de_pago_archivo)
       + (SELECT count(*) FROM public.envio_de_pedido) + (SELECT count(*) FROM public.destinatario_de_pedidos) INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay pedidos de pago cargados (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.envio_de_pedido;
DROP TABLE public.pedido_de_pago_archivo;
DROP TABLE public.pedido_de_pago_factura;
DROP TABLE public.pedido_de_pago;
DROP TABLE public.destinatario_de_pedidos;
DROP FUNCTION public.pedido_de_pago_validar_alta();
DROP FUNCTION public.pedido_factura_validar_alta();
DROP FUNCTION public.pedido_de_pago_comprobar_total();
DROP FUNCTION public.pedido_archivo_validar_alta();
DROP FUNCTION public.destinatario_validar_alta();
DROP FUNCTION public.envio_de_pedido_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0196_pedidos_de_pago.sql';
  END IF;
END
$$;
