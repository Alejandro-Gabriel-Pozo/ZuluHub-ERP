-- 0336_revertir_pedido_sin_correo: deshace 0336_pedido_sin_correo.
--
-- NO se puede deshacer con datos guardados: FRENA (55000) si hay pedidos sin destinatario o marcados «enviado por otro medio». Hay que AVISAR AL DUEÑO antes. Se corre a mano, revisado, en UNA transacción,
-- con el rol dueño de la base. Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_sin_destinatario bigint := 0;
  v_marcas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  -- Los bloqueos duran hasta el fin de la transacción: nada se inserta entre el conteo y el borrado.
  IF to_regclass('public.pedido_de_pago') IS NOT NULL THEN
    LOCK TABLE public.pedido_de_pago IN SHARE ROW EXCLUSIVE MODE;
  END IF;
  IF to_regclass('public.envio_por_otro_medio') IS NOT NULL THEN
    LOCK TABLE public.envio_por_otro_medio IN ACCESS EXCLUSIVE MODE;
  END IF;
  IF to_regclass('public.pedido_de_pago') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.pedido_de_pago WHERE destinatario IS NULL' INTO v_sin_destinatario;
  END IF;
  IF to_regclass('public.envio_por_otro_medio') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.envio_por_otro_medio' INTO v_marcas;
  END IF;
  IF v_sin_destinatario > 0 OR v_marcas > 0 THEN
    RAISE EXCEPTION 'hay % pedidos sin destinatario y % marcas de envío: no se revierte 0336 sin avisar al dueño', v_sin_destinatario, v_marcas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE IF EXISTS public.envio_por_otro_medio;
DROP FUNCTION IF EXISTS public.envio_por_otro_medio_validar_alta();
DO $$
BEGIN
  IF to_regclass('public.pedido_de_pago') IS NOT NULL THEN
    ALTER TABLE public.pedido_de_pago ALTER COLUMN destinatario SET NOT NULL;
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0336_pedido_sin_correo.sql';
  END IF;
END
$$;
