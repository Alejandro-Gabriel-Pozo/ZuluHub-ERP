-- 0283_revertir_pedir_de_nuevo_lo_de_un_pedido_cerrado: el candado vuelve a la función de 0281 (un pedido cerrado vuelve a impedir pedir sus facturas). No borra datos: las facturas ya pedidas dos veces quedan como están.
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla avisa (55000) solo si 0281 ya no está.
--
--     BEGIN;
--     \i migraciones/reversiones/0283_revertir_pedir_de_nuevo_lo_de_un_pedido_cerrado.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.pedido_factura_en_un_solo_pedido()') IS NULL THEN
    RAISE EXCEPTION '0281 no está aplicada (falta el candado de una factura por pedido)' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION pedido_factura_en_un_solo_pedido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-de-factura:' || NEW.empresa_id::text || ':' || NEW.comprobante_id::text, 0));
  IF EXISTS (
    SELECT 1
      FROM public.pedido_de_pago_factura l
      JOIN public.pedido_de_pago p ON p.id = l.pedido_id AND p.empresa_id = l.empresa_id
     WHERE l.empresa_id = NEW.empresa_id AND l.comprobante_id = NEW.comprobante_id AND l.pedido_id <> NEW.pedido_id AND p.anula_a IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.pedido_de_pago e WHERE e.empresa_id = p.empresa_id AND e.anula_a = p.id)
  ) THEN
    RAISE EXCEPTION 'la factura ya está en otro pedido sin anular' USING ERRCODE = '23505', CONSTRAINT = 'pedido_factura_en_un_solo_pedido';
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0283_pedir_de_nuevo_lo_de_un_pedido_cerrado.sql';
  END IF;
END
$$;
