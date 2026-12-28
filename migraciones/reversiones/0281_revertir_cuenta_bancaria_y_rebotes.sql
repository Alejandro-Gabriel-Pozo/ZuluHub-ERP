-- 0281_revertir_cuenta_bancaria_y_rebotes: quita la cuenta del proveedor, el candado de una factura por pedido y los rebotes; la base vuelve a como estaba con 0280. FRENA (55000) si hay
-- una sola fila en cualquiera de las tablas que borra (avisarle al dueño antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0281_revertir_cuenta_bancaria_y_rebotes.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0281 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuenta_bancaria_del_proveedor') IS NULL THEN
    RAISE EXCEPTION '0281 no está aplicada (falta cuenta_bancaria_del_proveedor)' USING ERRCODE = '55000';
  END IF;
  -- TODAS las tablas que esta reversión borra: con una sola fila en cualquiera, se frena.
  SELECT (SELECT count(*) FROM public.cuenta_bancaria_del_proveedor)
       + (SELECT count(*) FROM public.confirmacion_de_cuenta)
       + (SELECT count(*) FROM public.problema_de_cuenta)
       + (SELECT count(*) FROM public.contacto_anterior_de_parte)
       + (SELECT count(*) FROM public.pedido_cuenta)
       + (SELECT count(*) FROM public.pago_cuenta)
       + (SELECT count(*) FROM public.rebote_de_pedido)
       + (SELECT count(*) FROM public.reenvio_de_pedido)
       + (SELECT count(*) FROM public.aviso_de_cambio)
       + (SELECT count(*) FROM public.envio_de_aviso)
       + (SELECT count(*) FROM public.respuesta_de_pago_sobre_pedido)
       + (SELECT count(*) FROM public.respuesta_de_pago_a_cuenta_sobre_pedido)
    INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay cuentas, rebotes, reenvíos, avisos, respuestas de pago o contactos anteriores (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER pedido_factura_zz_un_solo_pedido ON public.pedido_de_pago_factura;
DROP FUNCTION public.pedido_factura_en_un_solo_pedido();
DROP TRIGGER envio_numero ON public.envio_de_pedido;
DROP FUNCTION public.envio_de_pedido_validar_numero();
DROP POLICY envio_publico_por_id ON public.envio_de_pedido;
REVOKE SELECT (empresa_id, pedido_id, numero_de_envio, id_del_proveedor) ON public.envio_de_pedido FROM pedernal_publico;
DROP INDEX public.envio_de_pedido_proveedor_ix;
DROP INDEX public.envio_de_pedido_enviado_por_numero_uk;
ALTER TABLE public.envio_de_pedido DROP COLUMN numero_de_envio;
ALTER TABLE public.envio_de_pedido DROP COLUMN asunto;
DROP TABLE public.respuesta_de_pago_a_cuenta_sobre_pedido;
DROP TABLE public.respuesta_de_pago_sobre_pedido;
DROP TABLE public.envio_de_aviso;
DROP TABLE public.aviso_de_cambio;
CREATE UNIQUE INDEX envio_de_pedido_enviado_uk ON public.envio_de_pedido (empresa_id, pedido_id) WHERE resultado = 'ENVIADO';

DROP TABLE public.reenvio_de_pedido;
DROP TABLE public.rebote_de_pedido;
DROP TABLE public.pago_cuenta;
DROP TABLE public.pedido_cuenta;
DROP TABLE public.problema_de_cuenta;
DROP TABLE public.confirmacion_de_cuenta;
DROP TABLE public.cuenta_bancaria_del_proveedor;
DROP TABLE public.contacto_anterior_de_parte;
DROP FUNCTION public.reenvio_de_pedido_validar_alta();
DROP FUNCTION public.cuenta_bancaria_del_proveedor_validar_persona();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0281_cuenta_bancaria_y_rebotes.sql';
  END IF;
END
$$;
