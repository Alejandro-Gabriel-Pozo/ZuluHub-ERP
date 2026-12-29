-- 0288_anulacion_de_cobro_de_reserva: anular una SEÑA mal cargada (tramo T7 de Reservas, PR 1; dueño 28/12/2026: DEC-RES-125 y 126).
-- ADITIVA sobre las filas: una tabla nueva y sus disparadores. REEMPLAZA la función del tope de 0259 para que un cobro anulado deje de contar. No guarda el importe (es del ingreso de Caja).
--
--  * El cobro NO se borra ni se cambia: la anulación es otra fila, con quién, cuándo y por qué. Un cobro se anula UNA vez y entero.
--  * Solo alta. La fila se escribe cuando el ingreso de Caja ya está anulado y la seña ya tiene su espejo en el libro, todo en la MISMA transacción.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE. Claves foráneas compuestas con la empresa. `id` lo manda la app (idempotencia).
--  * Reversión: `migraciones/reversiones/0288_revertir_anulacion_de_cobro_de_reserva.sql`. FRENA (55000) si hay anulaciones.

DO $$
BEGIN
  IF to_regclass('public.cobro_de_reserva') IS NULL OR to_regclass('public.saldo_de_asiento') IS NULL OR to_regclass('public.cobro') IS NULL
     OR to_regprocedure('public.cobro_de_reserva_verificar_tope()') IS NULL THEN
    RAISE EXCEPTION '0288 requiere 0027, 0092 y 0259 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.anulacion_de_cobro_de_reserva') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0288 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE cobro_de_reserva ADD CONSTRAINT cobro_de_reserva_id_empresa_estadia_uk UNIQUE (id, empresa_id, sucursal_id, estadia_id);

CREATE TABLE anulacion_de_cobro_de_reserva (
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  cobro_id    uuid NOT NULL,
  motivo      text NOT NULL,
  anulado_por uuid NOT NULL,
  anulado_en  timestamptz NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT anulacion_de_cobro_de_reserva_pkey PRIMARY KEY (id),
  CONSTRAINT anulacion_de_cobro_de_reserva_cobro_uk UNIQUE (empresa_id, cobro_id),
  CONSTRAINT anulacion_de_cobro_de_reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT anulacion_de_cobro_de_reserva_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, sucursal_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, sucursal_id, estadia_id),
  CONSTRAINT anulacion_de_cobro_de_reserva_anulado_por_fkey FOREIGN KEY (anulado_por) REFERENCES persona (id),
  CONSTRAINT anulacion_de_cobro_de_reserva_motivo_ck CHECK (motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500)
);
CREATE INDEX anulacion_de_cobro_de_reserva_estadia_ix ON anulacion_de_cobro_de_reserva (empresa_id, estadia_id);

CREATE FUNCTION anulacion_de_cobro_de_reserva_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro public.cobro_de_reserva%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'anular una seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'anulacion_de_cobro_de_reserva_aislamiento';
  END IF;
  IF NEW.anulado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la anulación la hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_persona_del_contexto';
  END IF;
  -- La estadía se toma: un cobro nuevo a la vez espera y calcula el tope con la anulación a la vista.
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT * INTO v_cobro FROM public.cobro_de_reserva c WHERE c.id = NEW.cobro_id AND c.empresa_id = NEW.empresa_id;
  -- Todos los movimientos de caja de ese ingreso tienen su anulación.
  IF EXISTS (
    SELECT 1 FROM public.cobro k
     WHERE k.empresa_id = NEW.empresa_id AND k.origen_tipo = 'caja.movimiento_de_dinero' AND k.origen_id = v_cobro.ingreso_id
       AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja a WHERE a.empresa_id = k.empresa_id AND a.anula_a = k.movimiento_id)
  ) THEN
    RAISE EXCEPTION 'la seña se anula con su ingreso de caja' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_caja';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.saldo_de_asiento s WHERE s.empresa_id = NEW.empresa_id AND s.asiento_id = v_cobro.asiento_id AND s.anulado
  ) THEN
    RAISE EXCEPTION 'la seña se anula con su asiento en la cuenta del cliente' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_libro';
  END IF;
  RETURN NEW;
END
$$;

-- El tope de 0259, sin contar los cobros anulados.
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

CREATE TRIGGER anulacion_de_cobro_de_reserva_alta BEFORE INSERT ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION anulacion_de_cobro_de_reserva_validar_alta();
CREATE TRIGGER anulacion_de_cobro_de_reserva_solo_insercion BEFORE UPDATE ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER anulacion_de_cobro_de_reserva_sin_borrado BEFORE DELETE ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER anulacion_de_cobro_de_reserva_sin_truncate BEFORE TRUNCATE ON anulacion_de_cobro_de_reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON anulacion_de_cobro_de_reserva FROM PUBLIC;
REVOKE ALL ON FUNCTION anulacion_de_cobro_de_reserva_validar_alta() FROM PUBLIC;
GRANT SELECT ON anulacion_de_cobro_de_reserva TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cobro_id, motivo, anulado_por, anulado_en) ON anulacion_de_cobro_de_reserva TO pedernal_app;

ALTER TABLE anulacion_de_cobro_de_reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE anulacion_de_cobro_de_reserva FORCE ROW LEVEL SECURITY;
CREATE POLICY anulacion_de_cobro_de_reserva_app_leer ON anulacion_de_cobro_de_reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY anulacion_de_cobro_de_reserva_app_alta ON anulacion_de_cobro_de_reserva FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
