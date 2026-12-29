-- 0275: un ticket no queda en una factura electrónica y además en una factura cargada a mano (dueño, 29/12/2026: «Lo impide la base», «aun con dos personas a la vez»).
-- 0242 ya lo cerró para el ticket INCLUIDO en la deuda de una factura cargada. Faltaba el otro camino: el vínculo de un COBRO de ticket con un comprobante cargado (0157).
--   1. `ticket_con_factura_de_arca`: la regla, una vez. Vale como factura la que sigue vigente para la aplicación (`motivoDeNoVigencia`): ni rechazada ni descartada, del ambiente actual de su
--      punto de venta y sin notas de crédito AUTORIZADAS por el total.
--   2. Vincular un cobro de un ticket con factura: se rechaza (`vcvc_ticket_facturado`). Y `ventas_cargadas_disponible_del_cobro` da 0, así la lista no lo ofrece.
--   3. Facturar un ticket con un cobro ya vinculado: se rechaza (`documento_ticket_cobro_en_factura_cargada`).
-- Los dos disparadores toman la fila del ticket `FOR UPDATE` antes de mirar: vincular y facturar a la vez se turnan. El de vincular se llama `vcvc_a_…` para correr antes que `vcvc_validar` (ticket antes
-- que sesión de caja, el orden de anular un ticket). No toca datos: lo que ya estuviera cruzado no se revisa.
-- Reversión: `migraciones/reversiones/0275_revertir_ticket_en_una_sola_factura.sql`.
-- DEPENDE de 0029, 0157, 0216 y 0242.

DO $$
BEGIN
  IF to_regclass('public.documento_de_ticket') IS NULL OR to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NULL
     OR to_regprocedure('public.ventas_cargadas_disponible_del_cobro(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0275 necesita 0029, 0157 y 0216 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION ticket_con_factura_de_arca(p_empresa uuid, p_ticket uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT EXISTS (
    SELECT 1
      FROM public.documento_de_ticket d
      JOIN public.comprobante c ON c.empresa_id = d.empresa_id AND c.id = d.comprobante_id
      JOIN public.punto_de_venta p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_id
     WHERE d.empresa_id = p_empresa AND d.ticket_id = p_ticket AND d.vigente
       AND c.estado NOT IN ('RECHAZADO', 'DESCARTADO') AND c.ambiente = p.ambiente
       AND c.total > coalesce((SELECT sum(n.total)
                                 FROM public.comprobante n
                                WHERE n.empresa_id = c.empresa_id AND n.comprobante_asociado_id = c.id
                                  AND n.tipo_comprobante LIKE 'NOTA_CREDITO%' AND n.estado = 'AUTORIZADO'), 0))
$$;
REVOKE ALL ON FUNCTION ticket_con_factura_de_arca(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ticket_con_factura_de_arca(uuid, uuid) TO pedernal_app;

-- El ticket de un cobro, o NULL si el cobro no es de un ticket.
CREATE FUNCTION ticket_de_un_cobro(p_empresa uuid, p_cobro uuid) RETURNS uuid LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT k.ticket_id
    FROM public.cobro c
    JOIN public.cobranza_de_ticket k ON k.empresa_id = c.empresa_id AND k.id = c.origen_id
   WHERE c.empresa_id = p_empresa AND c.movimiento_id = p_cobro AND c.origen_tipo = 'ventas.cobranza_de_ticket'
$$;
REVOKE ALL ON FUNCTION ticket_de_un_cobro(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ticket_de_un_cobro(uuid, uuid) TO pedernal_app;

CREATE FUNCTION vinculo_de_ticket_sin_factura() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ticket uuid := public.ticket_de_un_cobro(NEW.empresa_id, NEW.cobro_id);
BEGIN
  IF v_ticket IS NOT NULL THEN
    PERFORM 1 FROM public.ticket t WHERE t.empresa_id = NEW.empresa_id AND t.id = v_ticket FOR UPDATE;
    IF public.ticket_con_factura_de_arca(NEW.empresa_id, v_ticket) THEN
      RAISE EXCEPTION 'la venta de ese cobro ya tiene factura electrónica' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_ticket_facturado';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER vcvc_a_ticket_sin_factura BEFORE INSERT ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION vinculo_de_ticket_sin_factura();

CREATE FUNCTION documento_de_ticket_sin_cobro_cargado() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.ticket t WHERE t.empresa_id = NEW.empresa_id AND t.id = NEW.ticket_id FOR UPDATE;
  IF EXISTS (
    SELECT 1
      FROM public.cobranza_de_ticket k
      JOIN public.cobro c ON c.empresa_id = k.empresa_id AND c.origen_tipo = 'ventas.cobranza_de_ticket' AND c.origen_id = k.id
      JOIN public.vinculo_de_cobro_de_venta_cargada v ON v.empresa_id = c.empresa_id AND v.cobro_id = c.movimiento_id AND v.vigente
     WHERE k.empresa_id = NEW.empresa_id AND k.ticket_id = NEW.ticket_id) THEN
    RAISE EXCEPTION 'el cobro de esa venta está en una factura cargada' USING ERRCODE = '23514', CONSTRAINT = 'documento_ticket_cobro_en_factura_cargada';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER documento_zz_sin_cobro_cargado BEFORE INSERT ON documento_de_ticket FOR EACH ROW EXECUTE FUNCTION documento_de_ticket_sin_cobro_cargado();

-- La regla de lo disponible (0216) con el caso nuevo; lo demás, igual.
CREATE OR REPLACE FUNCTION ventas_cargadas_disponible_del_cobro(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN c.origen_tipo = 'caja.movimiento_de_dinero' AND EXISTS (
           SELECT 1 FROM public.asiento_de_saldo a
            WHERE a.empresa_id = c.empresa_id AND a.origen_tipo = c.origen_tipo AND a.origen_id = c.origen_id AND a.anula_a IS NULL
              AND NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo e WHERE e.empresa_id = a.empresa_id AND e.anula_a = a.id))
      THEN NULL
    -- 0275: la venta de ese cobro ya tiene factura electrónica: no hay nada para vincular.
    WHEN public.ticket_con_factura_de_arca(c.empresa_id, public.ticket_de_un_cobro(c.empresa_id, c.movimiento_id)) THEN 0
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
