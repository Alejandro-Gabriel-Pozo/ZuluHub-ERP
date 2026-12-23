-- 0222_revertir: vuelve la función del disparador `vcvc_validar` a la de 0216 (sin tope por total) y borra su fila del registro. No toca datos.
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0222_revertir_tope_de_vinculos_por_total_del_comprobante.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ventas_cargadas_vinculo_validar' AND prosrc LIKE '%vcvc_importe_excede_el_total%') THEN
    RAISE EXCEPTION '0222 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION ventas_cargadas_vinculo_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante record;
  v_cobro record;
  v_sucursal uuid;
  v_origen record;
  v_disponible numeric;
BEGIN
  SELECT c.estado, c.sucursal_id INTO v_comprobante FROM public.comprobante_de_venta_cargado c
    WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id FOR SHARE;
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
  -- 0216: el bloqueo va APARTE de la lectura. `FOR SHARE` pasa por la política de UPDATE de sesion_caja, que no alcanza a las sesiones CERRADAS: junto con la lectura, como en 0157, un cobro de una caja ya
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
  -- 0216. Solo se bloquea el ORIGEN después del comprobante y de la sesión (ver el orden en el encabezado); cada consulta que sigue ve lo que confirmó quien tuvo el bloqueo antes.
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
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0222_tope_de_vinculos_por_total_del_comprobante.sql';
  END IF;
END
$$;
