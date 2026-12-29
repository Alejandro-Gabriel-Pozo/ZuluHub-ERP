-- 0330_pedir_de_nuevo_lo_de_un_pedido_cerrado: un pedido cerrado a mano deja de impedir que sus facturas se vuelvan a pedir; la pantalla avisa y deja seguir (dueño, 26/12/2026, 3d; DEC-COM-264).
-- Cambia SOLO la función del candado «una factura, un pedido» de 0281: un pedido cerrado (`cierre_de_pedido`, 0207) ya no cuenta. No toca tablas ni datos. Dos pedidos ABIERTOS con la misma factura siguen
-- rechazados, con el mismo bloqueo por factura (dos pedidos a la vez: entra uno).
-- Reversión: `migraciones/reversiones/0330_revertir_pedir_de_nuevo_lo_de_un_pedido_cerrado.sql` (vuelve a la función de 0281; las filas ya cargadas quedan).
-- DEPENDE de 0207 y 0281. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.cierre_de_pedido') IS NULL OR to_regclass('public.pedido_de_pago_factura') IS NULL OR to_regprocedure('public.pedido_factura_en_un_solo_pedido()') IS NULL THEN
    RAISE EXCEPTION 'pedir de nuevo lo de un pedido cerrado requiere 0196, 0207 y 0281 aplicadas antes' USING ERRCODE = '55000';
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
       AND NOT EXISTS (SELECT 1 FROM public.cierre_de_pedido c WHERE c.empresa_id = p.empresa_id AND c.pedido_id = p.id)
  ) THEN
    RAISE EXCEPTION 'la factura ya está en otro pedido sin anular' USING ERRCODE = '23505', CONSTRAINT = 'pedido_factura_en_un_solo_pedido';
  END IF;
  RETURN NEW;
END
$$;
