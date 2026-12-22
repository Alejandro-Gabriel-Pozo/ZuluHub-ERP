-- 0221_revertir: vuelve la función del disparador `vcvc_validar` a la de 0157, borra la regla de 0221 y su fila del registro. No toca datos (solo vuelve a permitir esos vínculos).
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0221_revertir_vinculo_de_cobros_sin_doble_aplicacion.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.ventas_cargadas_cobro_aplicado_en_otro_lado(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0221 no está aplicada' USING ERRCODE = '55000';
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
  IF NEW.importe_cubierto > v_cobro.importe THEN
    RAISE EXCEPTION 'el vínculo no puede cubrir más que el importe del cobro' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_importe_excede_el_cobro';
  END IF;
  RETURN NEW;
END
$$;

DROP FUNCTION public.ventas_cargadas_cobro_aplicado_en_otro_lado(uuid, uuid);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0221_vinculo_de_cobros_sin_doble_aplicacion.sql';
  END IF;
END
$$;
