-- 0335_confirmacion_de_datos_fiscales: «confirmar» una factura que se cargó con los datos fiscales sin confirmar (0333; DEC-COM-272): quién, cuándo, con qué condición y qué crédito fiscal se toma. La factura NO se toca.
-- ADITIVA: una tabla nueva. No cambia ni borra ningún dato.
--  * Solo inserción (ni el dueño la modifica ni la borra); una sola confirmación por comprobante; la clave de idempotencia es única por empresa.
--  * El crédito entra en el MES DE LA CONFIRMACIÓN (`periodo`, que la base deriva de `confirmado_en` en hora de Argentina; la aplicación no escribe ninguno de los dos), no en el de la factura: no se mete crédito en un libro ya usado (SUPUESTO (DEC-COM-292), pendiente del dueño y del contador).
--  * No recalcula el costo del stock: se corrige a mano («Corregir»).
--  * Aislamiento: RLS forzada por empresa. Privilegios mínimos: la aplicación lee e inserta por columna.
-- Reversión aparte: `migraciones/reversiones/0335_revertir_confirmacion_de_datos_fiscales.sql` (FRENA si hay confirmaciones).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'datos_fiscales_sin_confirmar') THEN
    RAISE EXCEPTION '0335 necesita 0333 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.confirmacion_fiscal_de_comprobante') IS NOT NULL THEN
    RAISE EXCEPTION '0335: confirmacion_fiscal_de_comprobante ya existe' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE confirmacion_fiscal_de_comprobante (
  empresa_id            uuid NOT NULL REFERENCES empresa (id),
  comprobante_id        uuid NOT NULL,
  condicion_de_iva      text NOT NULL CONSTRAINT confirmacion_fiscal_condicion_ck CHECK (condicion_de_iva IN ('RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO', 'EXENTO')),
  credito_fiscal        numeric(18,2) NOT NULL CONSTRAINT confirmacion_fiscal_credito_ck CHECK (credito_fiscal >= 0 AND credito_fiscal < 10000000000000000),
  periodo               date NOT NULL CONSTRAINT confirmacion_fiscal_periodo_ck CHECK (periodo = date_trunc('month', periodo)::date),
  confirmado_por        uuid NOT NULL REFERENCES persona (id),
  confirmado_en         timestamptz NOT NULL DEFAULT now(),
  clave_idempotencia    text NOT NULL CONSTRAINT confirmacion_fiscal_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella                text NOT NULL CONSTRAINT confirmacion_fiscal_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  CONSTRAINT confirmacion_fiscal_credito_solo_inscripto_ck CHECK (condicion_de_iva = 'RESPONSABLE_INSCRIPTO' OR credito_fiscal = 0),
  CONSTRAINT confirmacion_fiscal_de_comprobante_pkey PRIMARY KEY (empresa_id, comprobante_id),
  CONSTRAINT confirmacion_fiscal_de_comprobante_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT confirmacion_fiscal_de_comprobante_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id)
);

-- Solo una factura marcada y vigente, y nunca más crédito que su IVA. El bloqueo compartido serializa la confirmación con la anulación.
CREATE FUNCTION confirmacion_fiscal_valida() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_iva numeric;
  v_marca boolean;
  v_estado text;
BEGIN
  SELECT c.iva, c.datos_fiscales_sin_confirmar, c.estado INTO v_iva, v_marca, v_estado
    FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND OR NOT v_marca OR v_estado <> 'REGISTRADO' THEN
    RAISE EXCEPTION 'solo se confirma una factura vigente con los datos fiscales sin confirmar' USING ERRCODE = '23514', CONSTRAINT = 'confirmacion_fiscal_comprobante_ck';
  END IF;
  IF NEW.credito_fiscal > v_iva THEN
    RAISE EXCEPTION 'el crédito no puede pasar el IVA de la factura' USING ERRCODE = '23514', CONSTRAINT = 'confirmacion_fiscal_credito_iva_ck';
  END IF;
  -- Un solo reloj: el período sale del momento de la confirmación, en hora de Argentina (como la fecha de negocio de las tablas vecinas, que la pone la base).
  NEW.periodo := date_trunc('month', NEW.confirmado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
  RETURN NEW;
END
$$;

CREATE TRIGGER confirmacion_fiscal_valida BEFORE INSERT ON confirmacion_fiscal_de_comprobante FOR EACH ROW EXECUTE FUNCTION confirmacion_fiscal_valida();
CREATE TRIGGER confirmacion_fiscal_solo_insercion BEFORE UPDATE OR DELETE ON confirmacion_fiscal_de_comprobante FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER confirmacion_fiscal_sin_truncate BEFORE TRUNCATE ON confirmacion_fiscal_de_comprobante FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON confirmacion_fiscal_de_comprobante FROM PUBLIC;
GRANT SELECT ON confirmacion_fiscal_de_comprobante TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, condicion_de_iva, credito_fiscal, confirmado_por, clave_idempotencia, huella) ON confirmacion_fiscal_de_comprobante TO pedernal_app;

ALTER TABLE confirmacion_fiscal_de_comprobante ENABLE ROW LEVEL SECURITY;
ALTER TABLE confirmacion_fiscal_de_comprobante FORCE ROW LEVEL SECURITY;
CREATE POLICY confirmacion_fiscal_de_comprobante_app_leer ON confirmacion_fiscal_de_comprobante FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY confirmacion_fiscal_de_comprobante_app_alta ON confirmacion_fiscal_de_comprobante FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND confirmado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
