-- 0221_vinculo_de_cobros_sin_doble_aplicacion: un cobro de caja NO se vincula a un comprobante de venta cargado si esa plata ya se usó en otro lado:
--   A) su ingreso de dinero tiene un asiento vigente en el libro de saldos (cobranza a cuenta o seña de un cliente): la misma plata bajaría la deuda Y marcaría cobrada una factura externa;
--   B) su origen (el ingreso de dinero o la cobranza del ticket) tiene una devolución no anulada: la plata ya salió. Lo parcialmente devuelto también queda sin vincular (SUPUESTO, DEC-CVC-058).
-- Caja ya impedía el camino inverso (no devuelve lo vinculado, `exigirOrigenSinVinculo`); este cierra el que faltaba.
--
-- Qué hace: crea `ventas_cargadas_cobro_aplicado_en_otro_lado` (la regla, UNA vez: la usan el disparador y la lista de cobros para vincular) y REEMPLAZA (CREATE OR REPLACE) la función del disparador
-- `vcvc_validar` de 0157, igual a la anterior más esos dos rechazos. No toca tablas ni datos. Los vínculos que YA existen no se revisan.
-- Reversión: `migraciones/reversiones/0221_revertir_vinculo_de_cobros_sin_doble_aplicacion.sql` (vuelve a la función de 0157; no pierde datos).
-- DEPENDE de 0091 y 0114 (devoluciones), 0092 (libro de saldos) y 0157.

DO $$
BEGIN
  IF to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NULL OR to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.movimiento_de_dinero') IS NULL THEN
    RAISE EXCEPTION '0221 necesita 0092, 0114 y 0157 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- `CUENTA_CORRIENTE`, `DEVUELTO` o NULL (libre). SECURITY INVOKER: con el rol de la aplicación rige la RLS de la empresa.
CREATE FUNCTION ventas_cargadas_cobro_aplicado_en_otro_lado(p_empresa uuid, p_cobro uuid) RETURNS text LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN c.origen_tipo = 'caja.movimiento_de_dinero' AND EXISTS (
           SELECT 1 FROM public.asiento_de_saldo a
            WHERE a.empresa_id = c.empresa_id AND a.origen_tipo = c.origen_tipo AND a.origen_id = c.origen_id AND a.anula_a IS NULL
              AND NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo e WHERE e.empresa_id = a.empresa_id AND e.anula_a = a.id))
      THEN 'CUENTA_CORRIENTE'
    -- La devolución de un ingreso cita `devuelve_a`; la de una cobranza de ticket, `devuelve_origen_*` (el mismo criterio que `movimiento_de_dinero_devolvible_de_origen`).
    WHEN EXISTS (
           SELECT 1 FROM public.movimiento_de_dinero d
            WHERE d.empresa_id = c.empresa_id
              AND ((d.devuelve_a = c.origen_id AND c.origen_tipo = 'caja.movimiento_de_dinero')
                   OR (d.devuelve_origen_tipo = c.origen_tipo AND d.devuelve_origen_id = c.origen_id))
              AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja x WHERE x.empresa_id = d.empresa_id AND x.anula_a = d.movimiento_id AND x.clase = 'ANULACION'))
      THEN 'DEVUELTO'
  END
    FROM public.cobro c
   WHERE c.empresa_id = p_empresa AND c.movimiento_id = p_cobro
$$;
REVOKE ALL ON FUNCTION ventas_cargadas_cobro_aplicado_en_otro_lado(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ventas_cargadas_cobro_aplicado_en_otro_lado(uuid, uuid) TO pedernal_app;

CREATE OR REPLACE FUNCTION ventas_cargadas_vinculo_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante record;
  v_cobro record;
  v_sucursal uuid;
  v_aplicado text;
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
    WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id FOR SHARE OF s;  -- la sesión de caja del cobro, FOR SHARE: quien anula un cobro toma esa sesión FOR UPDATE (caja), así vincular y anular se turnan
  IF v_sucursal IS DISTINCT FROM v_comprobante.sucursal_id THEN
    RAISE EXCEPTION 'el cobro es de otra sucursal que el comprobante' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_otra_sucursal';
  END IF;
  IF EXISTS (SELECT 1 FROM public.movimiento_caja a WHERE a.empresa_id = NEW.empresa_id AND a.anula_a = NEW.cobro_id) THEN
    RAISE EXCEPTION 'el cobro está anulado' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_anulado';
  END IF;
  -- 0221: la misma plata no se aplica dos veces. Se mira DESPUÉS de tomar la sesión FOR SHARE (quien devuelve la toma FOR UPDATE): o se ve la devolución acá o la devolución ve el vínculo.
  v_aplicado := public.ventas_cargadas_cobro_aplicado_en_otro_lado(NEW.empresa_id, NEW.cobro_id);
  IF v_aplicado = 'CUENTA_CORRIENTE' THEN
    RAISE EXCEPTION 'el cobro es de un ingreso que ya está asentado en la cuenta de un cliente' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_de_cuenta_corriente';
  END IF;
  IF v_aplicado = 'DEVUELTO' THEN
    RAISE EXCEPTION 'el cobro es de un origen con plata devuelta' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_cobro_devuelto';
  END IF;
  IF NEW.importe_cubierto > v_cobro.importe THEN
    RAISE EXCEPTION 'el vínculo no puede cubrir más que el importe del cobro' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_cobro';
  END IF;
  RETURN NEW;
END
$$;
