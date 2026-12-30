-- 0311_pago_de_la_estadia: distinguir la SEÑA del PAGO de la estadía hecho AL SALIR (el día de la salida o después, o ya finalizada).
-- ADITIVA: una columna con su CHECK y tres disparadores. Las filas que ya existen quedan como SEÑA por el valor por defecto: no se reescriben.
--
--  * Regla del dueño (DEC-RES-148): todo cobro anterior al día de salida sigue siendo seña, también con el huésped adentro. El día es el de corte 04:00 en la zona de la empresa:
--    ese valor vive SOLO en `cobro_de_reserva_poner_tipo` y se reemplaza por la jornada de Caja cuando exista.
--  * El tipo lo pone la BASE según el estado y la salida de la estadía al cobrar (una sola regla, un solo lugar): no lo manda la aplicación ni la pantalla.
--  * El asiento en la cuenta del cliente no cambia (no suma ni resta: no queda saldo a favor). El tope de lo cobrado cuenta los dos tipos.
--  * Un PAGO no se factura como seña ni se descuenta como seña de la factura final. Se anula igual que una seña, pero no se devuelve.
--  * Reversión: `migraciones/reversiones/0311_revertir_pago_de_la_estadia.sql`. FRENA (55000) si hay pagos.

DO $$
BEGIN
  IF to_regclass('public.cobro_de_reserva') IS NULL OR to_regclass('public.factura_de_sena') IS NULL OR to_regclass('public.sena_descontada') IS NULL
     OR to_regclass('public.devolucion_de_cobro_de_reserva') IS NULL OR to_regprocedure('public.fecha_de_negocio(timestamptz, text, time)') IS NULL THEN
    RAISE EXCEPTION '0311 requiere 0259, 0303 y 0310 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cobro_de_reserva' AND column_name = 'tipo') THEN
    RAISE EXCEPTION 'la columna de 0311 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE cobro_de_reserva ADD COLUMN tipo text NOT NULL DEFAULT 'SENA';
ALTER TABLE cobro_de_reserva ADD CONSTRAINT cobro_de_reserva_tipo_ck CHECK (tipo IN ('SENA', 'PAGO'));

CREATE FUNCTION cobro_de_reserva_poner_tipo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  -- El disparador de alta (0259) ya tomó la estadía y rechazó las canceladas y las que no se presentaron.
  SELECT CASE
           WHEN e.estado = 'FINALIZADA' THEN 'PAGO'
           WHEN e.estado = 'EN_CASA' AND public.fecha_de_negocio(NEW.cobrado_en, m.zona_horaria, TIME '04:00') >= e.salida THEN 'PAGO'
           ELSE 'SENA'
         END INTO NEW.tipo
    FROM public.estadia e JOIN public.empresa m ON m.id = e.empresa_id
   WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id;
  RETURN NEW;
END
$$;

CREATE FUNCTION pago_de_estadia_no_es_sena() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.cobro_de_reserva c WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.cobro_id AND c.tipo = 'PAGO') THEN
    IF TG_TABLE_NAME = 'factura_de_sena' THEN
      RAISE EXCEPTION 'un pago de la estadía no se factura como seña' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_de_un_pago';
    END IF;
    IF TG_TABLE_NAME = 'devolucion_de_cobro_de_reserva' THEN
      RAISE EXCEPTION 'un pago de la estadía no se devuelve como seña' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_de_un_pago';
    END IF;
    RAISE EXCEPTION 'un pago de la estadía no se descuenta como seña' USING ERRCODE = '23514', CONSTRAINT = 'sena_descontada_de_un_pago';
  END IF;
  RETURN NEW;
END
$$;

-- Los nombres fijan el orden (alfabético): el tipo se pone después del alta, y el freno del pago antes de las otras reglas de la seña.
CREATE TRIGGER cobro_de_reserva_tipo BEFORE INSERT ON cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION cobro_de_reserva_poner_tipo();
CREATE TRIGGER factura_de_pago BEFORE INSERT ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION pago_de_estadia_no_es_sena();
-- Corre antes que el alta de 0310 (orden alfabético).
CREATE TRIGGER devolucion_de_a_pago BEFORE INSERT ON devolucion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION pago_de_estadia_no_es_sena();
CREATE TRIGGER descuento_de_pago BEFORE INSERT ON sena_descontada FOR EACH ROW EXECUTE FUNCTION pago_de_estadia_no_es_sena();

REVOKE ALL ON FUNCTION cobro_de_reserva_poner_tipo(), pago_de_estadia_no_es_sena() FROM PUBLIC;
