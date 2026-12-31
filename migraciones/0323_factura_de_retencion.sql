-- 0323_factura_de_retencion: la factura de lo RETENIDO de una seña (la penalidad por cancelación). Dueño, A-112 punto 12: «Seña ya facturada y retenida: no se emite nada más. Cobrada sin factura y retenida:
-- va a Pendientes de facturar.»
-- ADITIVA: una tabla nueva, sus disparadores y un origen más de comprobante. No toca filas.
--
--  * `factura_de_retencion`: la factura de una retención (0312), por lo retenido. Su `id` lo elige la aplicación (idempotencia) y es el `origen_id` del comprobante. Una retención tiene a lo sumo UNA que siga
--    valiendo (no rechazada, no descartada, no acreditada entera). Con su nota de crédito total deja de valer y la retención vuelve a quedar por facturar.
--  * No se factura dos veces la misma plata: con la seña facturada no se factura la retención, y con la retención facturada no se factura la seña.
--  * Una retención facturada no se anula: antes va la nota de crédito.
--  * La estadía se toma: facturar, anular la retención y facturar la seña se ponen en fila.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE.
--  * Reversión: `migraciones/reversiones/0323_revertir_factura_de_retencion.sql`. FRENA (55000) si hay facturas de retención.

DO $$
BEGIN
  IF to_regclass('public.resolucion_de_sena') IS NULL OR to_regclass('public.factura_de_sena') IS NULL
     OR to_regprocedure('public.factura_de_estadia_sigue_valiendo(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0323 necesita 0301, 0303 y 0312 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_de_retencion') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0323 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
ALTER TABLE comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'ESTADIA', 'REEMISION_DE_ESTADIA',
   'SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA', 'RETENCION_DE_SENA'));

CREATE TABLE factura_de_retencion (
  id             uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  estadia_id     uuid NOT NULL,
  cobro_id       uuid NOT NULL,
  resolucion_id  uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  alicuota       text,                             -- la que eligió quien facturó; vacía en letra C
  vuelta         integer NOT NULL,                 -- la fija la base: cuántas facturas tuvo ya esta retención, más una
  huella         text NOT NULL,
  hecha_por      uuid NOT NULL,
  hecha_en       timestamptz NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT factura_de_retencion_pkey PRIMARY KEY (id),
  CONSTRAINT factura_de_retencion_comprobante_uk UNIQUE (empresa_id, comprobante_id),
  CONSTRAINT factura_de_retencion_un_vigente_uk UNIQUE (empresa_id, resolucion_id, vuelta),
  CONSTRAINT factura_de_retencion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT factura_de_retencion_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT factura_de_retencion_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, estadia_id),
  CONSTRAINT factura_de_retencion_resolucion_fkey FOREIGN KEY (resolucion_id, empresa_id) REFERENCES resolucion_de_sena (id, empresa_id),
  CONSTRAINT factura_de_retencion_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante (id, empresa_id),
  CONSTRAINT factura_de_retencion_hecha_por_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT factura_de_retencion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX factura_de_retencion_por_estadia_idx ON factura_de_retencion (empresa_id, estadia_id);

CREATE FUNCTION factura_de_retencion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_res public.resolucion_de_sena%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'facturar una retención exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'factura_de_retencion_aislamiento';
  END IF;
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_retencion_persona_del_contexto';
  END IF;
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT * INTO v_res FROM public.resolucion_de_sena r WHERE r.id = NEW.resolucion_id AND r.empresa_id = NEW.empresa_id;
  IF v_res.id IS NULL OR v_res.tipo <> 'RETENCION' OR v_res.estadia_id <> NEW.estadia_id OR v_res.cobro_id <> NEW.cobro_id OR v_res.sucursal_id <> NEW.sucursal_id
     OR EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = NEW.empresa_id AND x.resolucion_id = NEW.resolucion_id) THEN
    RAISE EXCEPTION 'se factura una retención vigente de esa seña' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_retencion_de_una_vigente';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_sena f
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'la seña ya está facturada: no se emite nada más' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_retencion_sena_facturada';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA' AND c.total = v_res.importe
       AND c.origen_tipo = 'RETENCION_DE_SENA' AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura es la que se pidió, por lo retenido' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_retencion_de_su_importe';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_retencion f
     WHERE f.empresa_id = NEW.empresa_id AND f.resolucion_id = NEW.resolucion_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'esa retención ya está facturada' USING ERRCODE = '23505', CONSTRAINT = 'factura_de_retencion_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.factura_de_retencion f WHERE f.empresa_id = NEW.empresa_id AND f.resolucion_id = NEW.resolucion_id;
  RETURN NEW;
END
$$;

CREATE FUNCTION anulacion_de_retencion_facturada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e
    JOIN public.resolucion_de_sena r ON r.estadia_id = e.id AND r.empresa_id = e.empresa_id
   WHERE r.id = NEW.resolucion_id AND r.empresa_id = NEW.empresa_id FOR UPDATE OF e;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_retencion f
     WHERE f.empresa_id = NEW.empresa_id AND f.resolucion_id = NEW.resolucion_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'la retención tiene una factura: antes va su nota de crédito' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_resolucion_de_sena_facturada';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION sena_con_retencion_facturada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_retencion f
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'lo retenido de esta seña ya está facturado' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_con_retencion_facturada';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER factura_de_retencion_alta BEFORE INSERT ON factura_de_retencion FOR EACH ROW EXECUTE FUNCTION factura_de_retencion_validar_alta();
CREATE TRIGGER factura_de_retencion_solo_insercion BEFORE UPDATE ON factura_de_retencion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER factura_de_retencion_sin_borrado BEFORE DELETE ON factura_de_retencion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER factura_de_retencion_sin_truncate BEFORE TRUNCATE ON factura_de_retencion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER anulacion_de_resolucion_de_sena_facturada BEFORE INSERT ON anulacion_de_resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION anulacion_de_retencion_facturada();
CREATE TRIGGER factura_de_sena_con_retencion BEFORE INSERT ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION sena_con_retencion_facturada();

REVOKE ALL ON factura_de_retencion FROM PUBLIC;
REVOKE ALL ON FUNCTION factura_de_retencion_validar_alta(), anulacion_de_retencion_facturada(), sena_con_retencion_facturada() FROM PUBLIC;
GRANT SELECT ON factura_de_retencion TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cobro_id, resolucion_id, comprobante_id, alicuota, huella, hecha_por, hecha_en) ON factura_de_retencion TO pedernal_app;

ALTER TABLE factura_de_retencion ENABLE ROW LEVEL SECURITY;
ALTER TABLE factura_de_retencion FORCE ROW LEVEL SECURITY;
CREATE POLICY factura_de_retencion_app_leer ON factura_de_retencion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY factura_de_retencion_app_alta ON factura_de_retencion FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
