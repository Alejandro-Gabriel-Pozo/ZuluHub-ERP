-- 0221_vinculo_de_cobros_sin_doble_aplicacion: un cobro de caja no se vincula a un comprobante de venta cargado por más plata de la que de verdad queda disponible.
--   A) Si su ingreso de dinero tiene un asiento vigente en el libro de saldos (cobranza a cuenta o seña), NO se vincula (dueño, 22/12/2026, «4. A»).
--   B) Si su origen (ingreso o cobranza de ticket) tiene devoluciones, se vincula SOLO el saldo no devuelto: cobrado − devuelto (dueño, 22/12/2026, «6. B»). Devuelto entero: no se vincula.
--      El saldo es por ORIGEN (se puede devolver por otro medio) y sale de `movimiento_de_dinero_devolvible_de_origen` (0114), la misma regla que usa Caja: las devoluciones ANULADAS no restan.
--   C) Lo vinculado a un comprobante no supera su total.
--   D) CORRIGE 0157: un cobro de una sesión de caja CERRADA no se podía vincular (se rechazaba como «de otra sucursal»).
-- Caja ya impide el camino inverso (no devuelve lo vinculado; DEC-CVC-029): para devolver hay que desvincular.
--
-- CONCURRENCIA. El disparador bloquea en este orden: comprobante FOR UPDATE → sesión de caja del cobro FOR SHARE → `pg_advisory_xact_lock` del ORIGEN.
--   * Dos vínculos al mismo comprobante se turnan en el FOR UPDATE; dos al mismo origen, en el advisory (valen también fuera de la aplicación, en READ COMMITTED).
--   * Contra una devolución o una anulación de Caja: ellas toman FOR UPDATE las sesiones abiertas o en conteo de los cobros del origen. Una sesión CERRADA no la bloquea Caja: ahí lo impide el
--     aislamiento SERIALIZABLE con el que la aplicación corre los dos lados (una de las dos transacciones falla y se reintenta). No se puede tomar FOR UPDATE del cobro: nadie tiene UPDATE sobre `cobro`.
--
-- Qué hace: crea `ventas_cargadas_disponible_del_cobro` (la regla, UNA vez: la usan el disparador y la lista de cobros para vincular) y REEMPLAZA la función del disparador `vcvc_validar` de 0157. No toca
-- tablas ni datos. Los vínculos que YA existen no se revisan. Las dos sumas excluyen al propio cobro: el disparador corre antes del ON CONFLICT y repetir un vínculo no puede contarse dos veces.
-- Reversión: `migraciones/reversiones/0221_revertir_vinculo_de_cobros_sin_doble_aplicacion.sql` (vuelve a la función de 0157; no borra datos).
-- DEPENDE de 0091 y 0114 (devoluciones), 0092 (libro de saldos) y 0157.

DO $$
BEGIN
  IF to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NULL OR to_regclass('public.asiento_de_saldo') IS NULL
     OR to_regprocedure('public.movimiento_de_dinero_devolvible_de_origen(uuid, text, uuid)') IS NULL THEN
    RAISE EXCEPTION '0221 necesita 0092, 0114 y 0157 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Cuánto de ese cobro se puede vincular hoy: NULL si su ingreso está en la cuenta de un cliente; si no, el menor entre su importe y lo que queda libre de su origen (saldo no devuelto − lo vinculado a OTROS
-- cobros del mismo origen), nunca menos de cero. SECURITY INVOKER: con el rol de la aplicación rige la RLS de la empresa.
CREATE FUNCTION ventas_cargadas_disponible_del_cobro(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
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
REVOKE ALL ON FUNCTION ventas_cargadas_disponible_del_cobro(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ventas_cargadas_disponible_del_cobro(uuid, uuid) TO pedernal_app;

CREATE OR REPLACE FUNCTION ventas_cargadas_vinculo_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante record;
  v_cobro record;
  v_sucursal uuid;
  v_origen record;
  v_disponible numeric;
  v_ya_vinculado numeric;
BEGIN
  SELECT c.estado, c.sucursal_id, c.total INTO v_comprobante FROM public.comprobante_de_venta_cargado c
    WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;  -- 0221: dos vínculos al mismo comprobante se turnan para sumar
  IF NOT FOUND OR v_comprobante.estado <> 'REGISTRADO' THEN
    RAISE EXCEPTION 'solo un comprobante registrado se vincula a cobros' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_comprobante_no_vigente';
  END IF;
  SELECT m.importe, m.sesion_id INTO v_cobro FROM public.movimiento_caja m WHERE m.id = NEW.cobro_id AND m.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;  -- un cobro que no existe lo rechaza la clave foránea (vcvc_cobro_fkey), con su propio nombre
  END IF;
  SELECT ca.sucursal_id INTO v_sucursal FROM public.sesion_caja s
    JOIN public.caja ca ON ca.id = s.caja_id AND ca.empresa_id = s.empresa_id
    WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id;
  -- 0221: el bloqueo va APARTE de la lectura. `FOR SHARE` pasa por la política de UPDATE de sesion_caja, que no alcanza a las sesiones CERRADAS: junto con la lectura, como en 0157, un cobro de una caja ya
  -- cerrada no se encontraba y se rechazaba como «de otra sucursal». Así, con la sesión abierta se la toma (quien anula la toma FOR UPDATE) y con la sesión cerrada no hay nada que tomar: en ella no se anula.
  PERFORM 1 FROM public.sesion_caja s WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_sucursal IS DISTINCT FROM v_comprobante.sucursal_id THEN
    RAISE EXCEPTION 'el cobro es de otra sucursal que el comprobante' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_otra_sucursal';
  END IF;
  IF EXISTS (SELECT 1 FROM public.movimiento_caja a WHERE a.empresa_id = NEW.empresa_id AND a.anula_a = NEW.cobro_id) THEN
    RAISE EXCEPTION 'el cobro está anulado' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_anulado';
  END IF;
  IF NEW.importe_cubierto > v_cobro.importe THEN
    RAISE EXCEPTION 'el vínculo no puede cubrir más que el importe del cobro' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_cobro';
  END IF;
  -- 0221. Solo se bloquea el ORIGEN después del comprobante y de la sesión (ver el orden en el encabezado); cada consulta que sigue ve lo que confirmó quien tuvo el bloqueo antes.
  SELECT c.origen_tipo, c.origen_id INTO v_origen FROM public.cobro c WHERE c.empresa_id = NEW.empresa_id AND c.movimiento_id = NEW.cobro_id;
  IF NOT FOUND THEN
    RETURN NEW;  -- un movimiento que no es un cobro lo rechaza la clave foránea
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('origen_de_cobro:' || NEW.empresa_id::text || ':' || v_origen.origen_tipo || ':' || v_origen.origen_id::text, 0));
  v_disponible := public.ventas_cargadas_disponible_del_cobro(NEW.empresa_id, NEW.cobro_id);
  IF v_disponible IS NULL THEN
    RAISE EXCEPTION 'el cobro es de un ingreso que ya está asentado en la cuenta de un cliente' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_de_cuenta_corriente';
  END IF;
  IF v_disponible = 0 THEN
    RAISE EXCEPTION 'la plata de ese cobro ya se devolvió' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_devuelto';
  END IF;
  IF NEW.importe_cubierto > v_disponible THEN
    RAISE EXCEPTION 'el vínculo no puede cubrir más que lo no devuelto' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_cobro';
  END IF;
  SELECT coalesce(sum(v.importe_cubierto), 0) INTO v_ya_vinculado FROM public.vinculo_de_cobro_de_venta_cargada v
    WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_id = NEW.comprobante_id AND v.vigente AND v.cobro_id <> NEW.cobro_id;
  IF v_ya_vinculado + NEW.importe_cubierto > v_comprobante.total THEN
    RAISE EXCEPTION 'lo vinculado no puede superar el total del comprobante' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_total';
  END IF;
  RETURN NEW;
END
$$;
