-- 0275_revertir: quita los dos disparadores y sus funciones y vuelve `ventas_cargadas_disponible_del_cobro` a la de 0216. No toca datos (solo vuelve a permitir el cruce).
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0275_revertir_ticket_en_una_sola_factura.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.ticket_con_factura_de_arca(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0275 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION ventas_cargadas_disponible_del_cobro(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN c.origen_tipo = 'caja.movimiento_de_dinero' AND EXISTS (
           SELECT 1 FROM public.asiento_de_saldo a
            WHERE a.empresa_id = c.empresa_id AND a.origen_tipo = c.origen_tipo AND a.origen_id = c.origen_id AND a.anula_a IS NULL
              AND NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo e WHERE e.empresa_id = a.empresa_id AND e.anula_a = a.id))
      THEN NULL
    ELSE greatest(0, least(
           m.importe,
           public.movimiento_de_dinero_devolvible_de_origen(c.empresa_id, c.origen_tipo, c.origen_id)
             - coalesce((SELECT sum(v.importe_cubierto)
                           FROM public.vinculo_de_cobro_de_venta_cargada v
                           JOIN public.cobro o ON o.empresa_id = v.empresa_id AND o.movimiento_id = v.cobro_id
                          WHERE v.empresa_id = c.empresa_id AND v.vigente AND v.cobro_id <> c.movimiento_id
                            AND o.origen_tipo = c.origen_tipo AND o.origen_id = c.origen_id), 0)))
  END
    FROM public.cobro c
    JOIN public.movimiento_caja m ON m.empresa_id = c.empresa_id AND m.id = c.movimiento_id
   WHERE c.empresa_id = p_empresa AND c.movimiento_id = p_cobro
$$;

DROP TRIGGER vcvc_a_ticket_sin_factura ON vinculo_de_cobro_de_venta_cargada;
DROP FUNCTION vinculo_de_ticket_sin_factura();
DROP TRIGGER documento_zz_sin_cobro_cargado ON documento_de_ticket;
DROP FUNCTION documento_de_ticket_sin_cobro_cargado();
DROP FUNCTION ticket_de_un_cobro(uuid, uuid);
DROP FUNCTION ticket_con_factura_de_arca(uuid, uuid);
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0275_ticket_en_una_sola_factura.sql';
  END IF;
END
$$;
