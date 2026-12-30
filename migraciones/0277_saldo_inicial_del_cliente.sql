-- 0277_saldo_inicial_del_cliente: lo que un cliente ya debía cuando la empresa empezó a usar el sistema (dueño, 29/12/2026, A-115 punto 3). Se carga de a un cliente, a mano (gerente o administrador).
-- ADITIVA: no rellena ni cambia filas.
--  1. Clase `SALDO_INICIAL` del libro (A_COBRAR, suma, con vencimiento).
--  2. `saldo_inicial_del_cliente`: una sola carga VIGENTE por cliente. No se borra ni se edita: se anula (queda quién, cuándo y por qué, con el espejo en el libro) y se puede cargar de nuevo.
-- Reversión: `migraciones/reversiones/0277_revertir_saldo_inicial_del_cliente.sql` (frena si ya se usó).
-- DEPENDE de 0092 y 0106.

ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'SALDO_INICIAL', '+', false, true)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;

CREATE TABLE saldo_inicial_del_cliente (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL,
  parte_id            uuid NOT NULL,
  sucursal_id         uuid NOT NULL,
  importe             numeric(18,2) NOT NULL,
  moneda              char(3) NOT NULL DEFAULT 'ARS',
  asiento_id          uuid NOT NULL,
  clave_idempotencia  uuid NOT NULL,
  cargado_por         uuid NOT NULL,
  cargado_en          timestamptz NOT NULL,
  anulado_por         uuid,
  anulado_en          timestamptz,
  anulacion_asiento_id uuid,
  anulacion_clave     uuid,
  motivo_de_anulacion text,
  CONSTRAINT saldo_inicial_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT saldo_inicial_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT saldo_inicial_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT saldo_inicial_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT saldo_inicial_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT saldo_inicial_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT saldo_inicial_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT saldo_inicial_anulacion_asiento_fkey FOREIGN KEY (empresa_id, anulacion_asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT saldo_inicial_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT saldo_inicial_anulado_por_fkey FOREIGN KEY (anulado_por) REFERENCES persona (id),
  CONSTRAINT saldo_inicial_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT saldo_inicial_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  CONSTRAINT saldo_inicial_anulacion_ck CHECK (num_nulls(anulado_por, anulado_en, anulacion_asiento_id, anulacion_clave, motivo_de_anulacion) IN (0, 5))
);

-- Una sola carga vigente por cliente: es el árbitro del doble clic y de dos personas a la vez.
CREATE UNIQUE INDEX saldo_inicial_un_vigente_uk ON saldo_inicial_del_cliente (empresa_id, parte_id) WHERE anulado_en IS NULL;

CREATE FUNCTION saldo_inicial_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_asiento record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() OR NEW.anulado_en IS NOT NULL THEN
      RAISE EXCEPTION 'el saldo inicial lo carga, vigente, la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'saldo_inicial_persona_del_contexto';
    END IF;
    SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id INTO v_asiento
      FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
    IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'SALDO_INICIAL' OR v_asiento.naturaleza IS DISTINCT FROM 'ORIGINAL'
       OR v_asiento.importe IS DISTINCT FROM NEW.importe OR v_asiento.parte_id IS DISTINCT FROM NEW.parte_id
       OR v_asiento.origen_tipo IS DISTINCT FROM 'cuenta_corriente.saldo_inicial' OR v_asiento.origen_id IS DISTINCT FROM NEW.clave_idempotencia THEN
      RAISE EXCEPTION 'el asiento tiene que ser el cargo de ESE saldo inicial, a su cliente y por su importe'
        USING ERRCODE = '23514', CONSTRAINT = 'saldo_inicial_asiento_valido';
    END IF;
    RETURN NEW;
  END IF;
  -- Solo se anula, una vez, y con el espejo de SU asiento; nada de lo cargado cambia.
  IF OLD.anulado_en IS NOT NULL OR NEW.anulado_en IS NULL OR NEW.anulado_por IS DISTINCT FROM public.app_persona_id()
     OR (NEW.empresa_id, NEW.id, NEW.parte_id, NEW.sucursal_id, NEW.importe, NEW.moneda, NEW.asiento_id, NEW.clave_idempotencia, NEW.cargado_por, NEW.cargado_en)
        IS DISTINCT FROM (OLD.empresa_id, OLD.id, OLD.parte_id, OLD.sucursal_id, OLD.importe, OLD.moneda, OLD.asiento_id, OLD.clave_idempotencia, OLD.cargado_por, OLD.cargado_en)
     OR NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.anulacion_asiento_id AND a.anula_a = NEW.asiento_id) THEN
    RAISE EXCEPTION 'un saldo inicial solo se anula, una vez y con el espejo de su asiento'
      USING ERRCODE = '23514', CONSTRAINT = 'saldo_inicial_solo_se_anula';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER saldo_inicial_validar BEFORE INSERT OR UPDATE ON saldo_inicial_del_cliente FOR EACH ROW EXECUTE FUNCTION saldo_inicial_validar();
CREATE TRIGGER saldo_inicial_no_se_borra BEFORE DELETE ON saldo_inicial_del_cliente FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER saldo_inicial_sin_truncate BEFORE TRUNCATE ON saldo_inicial_del_cliente FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON saldo_inicial_del_cliente FROM PUBLIC;
GRANT SELECT ON saldo_inicial_del_cliente TO pedernal_app;
GRANT INSERT (empresa_id, parte_id, sucursal_id, importe, asiento_id, clave_idempotencia, cargado_por, cargado_en) ON saldo_inicial_del_cliente TO pedernal_app;
GRANT UPDATE (anulado_por, anulado_en, anulacion_asiento_id, anulacion_clave, motivo_de_anulacion) ON saldo_inicial_del_cliente TO pedernal_app;

ALTER TABLE saldo_inicial_del_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE saldo_inicial_del_cliente FORCE ROW LEVEL SECURITY;
CREATE POLICY saldo_inicial_app_leer ON saldo_inicial_del_cliente FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY saldo_inicial_app_alta ON saldo_inicial_del_cliente FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY saldo_inicial_app_anular ON saldo_inicial_del_cliente FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id())) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
