-- 0310_devolucion_de_cobro_de_reserva: devolver una SEÑA, total o en partes (Reservas; dueño 29/12: cobrar, anular y devolver).
-- ADITIVA sobre las filas: siembra una clase del libro, una tabla nueva y sus disparadores. REEMPLAZA la función del tope (0259/0288) para que lo devuelto deje de contar.
--
--  * El cobro NO se borra ni se cambia: cada devolución es otra fila, con quién, cuándo y por qué. Solo alta. No guarda el importe (es del acto de Caja).
--  * La plata sale por Caja (`movimiento_de_dinero`, DEVOLUCION_DE_UN_COBRO) y en la cuenta del cliente queda un cargo `DEVOLUCION_DE_SENA` imputado contra la seña, por el mismo importe,
--    todo en la MISMA transacción. El tope lo imponen la base de Caja (no se devuelve más de lo que entró) y la del libro (no se imputa más que la seña), además de este vínculo uno a uno.
--  * Una seña con factura que sigue valiendo (0301, la misma regla que usa 0303 para anular) no se devuelve, y una seña con algo devuelto no se factura: la factura sería por todo lo cobrado.
--    Con la nota de crédito total la factura deja de valer y se puede devolver.
--  * `clase_de_asiento` es global, de solo inserción y con RLS FORZADA: como en 0182, se suelta la fuerza solo mientras se siembra y se restituye en la misma transacción.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE. Claves foráneas compuestas con la empresa. `id` lo manda la app (idempotencia).
--  * Reversión: `migraciones/reversiones/0310_revertir_devolucion_de_cobro_de_reserva.sql`. FRENA (55000) si hay devoluciones.

DO $$
BEGIN
  IF to_regclass('public.cobro_de_reserva') IS NULL OR to_regclass('public.anulacion_de_cobro_de_reserva') IS NULL OR to_regclass('public.clase_de_asiento') IS NULL
     OR to_regclass('public.saldo_de_imputacion') IS NULL OR to_regclass('public.movimiento_de_dinero') IS NULL
     OR to_regprocedure('public.cobro_de_reserva_verificar_tope()') IS NULL OR to_regclass('public.factura_de_sena') IS NULL THEN
    RAISE EXCEPTION '0310 requiere 0091, 0092, 0259, 0288 y 0303 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.devolucion_de_cobro_de_reserva') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0310 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'DEVOLUCION_DE_SENA', '+', false, false)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;

CREATE TABLE devolucion_de_cobro_de_reserva (
  id                      uuid NOT NULL DEFAULT uuidv7(),
  empresa_id              uuid NOT NULL,
  sucursal_id             uuid NOT NULL,
  estadia_id              uuid NOT NULL,
  cobro_id                uuid NOT NULL,
  movimiento_de_dinero_id uuid NOT NULL,   -- la salida de Caja: de ahí sale el importe
  asiento_id              uuid NOT NULL,   -- el cargo DEVOLUCION_DE_SENA en la cuenta del cliente
  motivo                  text NOT NULL,
  huella                  text NOT NULL,
  devuelto_por            uuid NOT NULL,
  devuelto_en             timestamptz NOT NULL,
  creado_en               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devolucion_de_cobro_de_reserva_pkey PRIMARY KEY (id),
  CONSTRAINT devolucion_de_cobro_de_reserva_movimiento_uk UNIQUE (empresa_id, movimiento_de_dinero_id),
  CONSTRAINT devolucion_de_cobro_de_reserva_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT devolucion_de_cobro_de_reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT devolucion_de_cobro_de_reserva_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, sucursal_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, sucursal_id, estadia_id),
  CONSTRAINT devolucion_de_cobro_de_reserva_movimiento_fkey FOREIGN KEY (empresa_id, movimiento_de_dinero_id) REFERENCES movimiento_de_dinero (empresa_id, id),
  CONSTRAINT devolucion_de_cobro_de_reserva_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT devolucion_de_cobro_de_reserva_devuelto_por_fkey FOREIGN KEY (devuelto_por) REFERENCES persona (id),
  CONSTRAINT devolucion_de_cobro_de_reserva_motivo_ck CHECK (motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500),
  CONSTRAINT devolucion_de_cobro_de_reserva_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX devolucion_de_cobro_de_reserva_estadia_ix ON devolucion_de_cobro_de_reserva (empresa_id, estadia_id);

CREATE FUNCTION devolucion_de_cobro_de_reserva_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro public.cobro_de_reserva%ROWTYPE;
  v_importe numeric;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'devolver una seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'devolucion_de_cobro_de_reserva_aislamiento';
  END IF;
  IF NEW.devuelto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la devolución la hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_persona_del_contexto';
  END IF;
  -- La estadía se toma: dos devoluciones, o devolver mientras se cobra o se anula, se turnan.
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT * INTO v_cobro FROM public.cobro_de_reserva c WHERE c.id = NEW.cobro_id AND c.empresa_id = NEW.empresa_id;
  IF EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = NEW.empresa_id AND a.cobro_id = NEW.cobro_id) THEN
    RAISE EXCEPTION 'una seña anulada no se devuelve' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_cobro_anulado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_sena f
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'la seña tiene una factura: antes va su nota de crédito' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_con_factura';
  END IF;
  SELECT m.importe INTO v_importe FROM public.movimiento_de_dinero m
   WHERE m.empresa_id = NEW.empresa_id AND m.id = NEW.movimiento_de_dinero_id AND m.sentido = 'SALIDA' AND m.categoria = 'DEVOLUCION_DE_UN_COBRO'
     AND m.devuelve_a = v_cobro.ingreso_id AND m.sucursal_id = NEW.sucursal_id;
  IF v_importe IS NULL THEN
    RAISE EXCEPTION 'la devolución es una salida de caja de ese ingreso' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_caja';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.asiento_de_saldo a
      JOIN public.saldo_de_imputacion i ON i.empresa_id = a.empresa_id AND i.saldado_id = a.id AND i.saldante_id = v_cobro.asiento_id
     WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id AND a.clase = 'DEVOLUCION_DE_SENA' AND a.anula_a IS NULL
       AND a.origen_tipo = 'reservas.devolucion_de_sena' AND a.origen_id = NEW.movimiento_de_dinero_id AND a.parte_id = v_cobro.cliente_parte_id
       AND a.importe = v_importe AND i.importe = v_importe
  ) THEN
    RAISE EXCEPTION 'la devolución queda en la cuenta del cliente, imputada a su seña' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_libro';
  END IF;
  RETURN NEW;
END
$$;

-- La otra mitad de la regla: con algo devuelto, la seña no se factura. La estadía se toma en las dos, así que a la vez se turnan.
CREATE FUNCTION factura_de_sena_devuelta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.devolucion_de_cobro_de_reserva d WHERE d.empresa_id = NEW.empresa_id AND d.cobro_id = NEW.cobro_id) THEN
    RAISE EXCEPTION 'no se factura una seña con devoluciones' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_cobro_devuelto';
  END IF;
  RETURN NEW;
END
$$;

-- Con algo devuelto no se anula: la anulación saca el cobro entero de lo cobrado y la devolución seguiría restando, dos veces. La salida es devolver el resto.
CREATE FUNCTION anulacion_de_sena_devuelta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.devolucion_de_cobro_de_reserva d WHERE d.empresa_id = NEW.empresa_id AND d.cobro_id = NEW.cobro_id) THEN
    RAISE EXCEPTION 'no se anula una seña con devoluciones' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_con_devoluciones';
  END IF;
  RETURN NEW;
END
$$;

-- El tope de 0288, sin lo devuelto.
CREATE OR REPLACE FUNCTION cobro_de_reserva_verificar_tope() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobrado numeric;
  v_debe numeric;
BEGIN
  SELECT COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.cobro_de_reserva c JOIN public.movimiento_de_dinero m ON m.empresa_id = c.empresa_id AND m.id = c.ingreso_id
   WHERE c.empresa_id = NEW.empresa_id AND c.estadia_id = NEW.estadia_id
     AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = c.empresa_id AND a.cobro_id = c.id);
  SELECT v_cobrado - COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.devolucion_de_cobro_de_reserva d JOIN public.movimiento_de_dinero m ON m.empresa_id = d.empresa_id AND m.id = d.movimiento_de_dinero_id
   WHERE d.empresa_id = NEW.empresa_id AND d.estadia_id = NEW.estadia_id;
  SELECT COALESCE((SELECT sum(f.importe) FROM public.cargo_de_folio f WHERE f.empresa_id = NEW.empresa_id AND f.estadia_id = NEW.estadia_id), 0)
       + COALESCE((SELECT sum(r.importe) FROM public.renglon_pactado r
                    WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.estado = 'VIGENTE' AND r.liquidacion_id IS NULL), 0)
    INTO v_debe;
  IF v_cobrado > v_debe THEN
    RAISE EXCEPTION 'lo cobrado no pasa lo que debe la estadía' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_tope';
  END IF;
  RETURN NULL;
END
$$;

-- El nombre lo hace correr antes que `anulacion_de_cobro_de_reserva_alta` (los disparadores van en orden alfabético).
CREATE TRIGGER anulacion_con_devoluciones BEFORE INSERT ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION anulacion_de_sena_devuelta();
CREATE TRIGGER factura_de_sena_devuelta BEFORE INSERT ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION factura_de_sena_devuelta();
CREATE TRIGGER devolucion_de_cobro_de_reserva_alta BEFORE INSERT ON devolucion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION devolucion_de_cobro_de_reserva_validar_alta();
CREATE TRIGGER devolucion_de_cobro_de_reserva_solo_insercion BEFORE UPDATE ON devolucion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER devolucion_de_cobro_de_reserva_sin_borrado BEFORE DELETE ON devolucion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER devolucion_de_cobro_de_reserva_sin_truncate BEFORE TRUNCATE ON devolucion_de_cobro_de_reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON devolucion_de_cobro_de_reserva FROM PUBLIC;
REVOKE ALL ON FUNCTION devolucion_de_cobro_de_reserva_validar_alta(), factura_de_sena_devuelta(), anulacion_de_sena_devuelta() FROM PUBLIC;
GRANT SELECT ON devolucion_de_cobro_de_reserva TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cobro_id, movimiento_de_dinero_id, asiento_id, motivo, huella, devuelto_por, devuelto_en) ON devolucion_de_cobro_de_reserva TO pedernal_app;

ALTER TABLE devolucion_de_cobro_de_reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE devolucion_de_cobro_de_reserva FORCE ROW LEVEL SECURITY;
CREATE POLICY devolucion_de_cobro_de_reserva_app_leer ON devolucion_de_cobro_de_reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY devolucion_de_cobro_de_reserva_app_alta ON devolucion_de_cobro_de_reserva FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
