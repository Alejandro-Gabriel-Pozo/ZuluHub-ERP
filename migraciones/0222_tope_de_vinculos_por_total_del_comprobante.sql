-- 0222_tope_de_vinculos_por_total_del_comprobante: lo vinculado a un comprobante de venta cargado no puede superar su total (dueño, 22/12/2026: «si no es así, el tope vuelve»; DEC-CVC-059).
-- Sin esto, lo cobrado de más quedaba vinculado sin registrarse como saldo a favor de nadie. Lo que sobre del cobro se ve en el control «diferencias contra la caja».
--
-- Solo REEMPLAZA la función del disparador `vcvc_validar` (la de 0216 más el tope). No toca tablas ni datos. Los vínculos que ya excedan NO se revisan ni se frenan: solo se valida lo que se inserta.
-- CONCURRENCIA: el comprobante pasa de FOR SHARE a FOR UPDATE, así dos vínculos a la misma factura se turnan y el segundo suma lo que confirmó el primero. Orden de bloqueos: comprobante → sesión → advisory del origen.
-- Reversión: `migraciones/reversiones/0222_revertir_tope_de_vinculos_por_total_del_comprobante.sql` (vuelve a la función de 0216; no borra datos).
-- DEPENDE de 0216.

DO $$
BEGIN
  IF to_regprocedure('public.ventas_cargadas_disponible_del_cobro(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0222 necesita 0216 aplicada antes' USING ERRCODE = '55000';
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
  v_ya_vinculado numeric;
BEGIN
  SELECT c.estado, c.sucursal_id, c.total INTO v_comprobante FROM public.comprobante_de_venta_cargado c
    WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;  -- 0222: dos vínculos a la misma factura se turnan para sumar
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
  -- 0222. La suma excluye al propio cobro (el disparador corre antes del ON CONFLICT) y repetir un vínculo IDÉNTICO no se controla: sigue siendo «ya estaba», aunque sea uno viejo que hoy excede.
  IF EXISTS (SELECT 1 FROM public.vinculo_de_cobro_de_venta_cargada v
              WHERE v.empresa_id = NEW.empresa_id AND v.cobro_id = NEW.cobro_id AND v.vigente
                AND v.comprobante_id = NEW.comprobante_id AND v.importe_cubierto = NEW.importe_cubierto) THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(sum(v.importe_cubierto), 0) INTO v_ya_vinculado FROM public.vinculo_de_cobro_de_venta_cargada v
    WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_id = NEW.comprobante_id AND v.vigente AND v.cobro_id <> NEW.cobro_id;
  IF v_ya_vinculado + NEW.importe_cubierto > v_comprobante.total THEN
    RAISE EXCEPTION 'lo vinculado no puede superar el total del comprobante' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_total';
  END IF;
  RETURN NEW;
END
$$;
