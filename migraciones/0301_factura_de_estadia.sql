-- 0301_factura_de_estadia: qué noches y consumos de la cuenta de una estadía están en qué factura (PR P1; plan aprobado por el orquestador, 29/12).
--
--  * `facturacion_de_estadia`: una factura pedida desde una estadía. Su `id` lo elige la aplicación (es la idempotencia) y es el `origen_id` del comprobante.
--  * `cargo_facturado`: qué cargo (una noche o un consumo) cubre y, en las noches, de dónde salió el tipo de habitación que se imprimió. Las dos tablas son de solo alta: nada se corrige ni se borra.
--  * Una estadía puede tener varias facturas, cada una con los cargos que cubre. Por defecto la aplicación propone una sola con noches y consumos (la base no lo impone).
--  * Un cargo está en A LO SUMO UNA factura que siga valiendo (`cargo_facturado_un_vigente_uk`, con un número de vuelta por cargo: dos a la vez calculan el mismo y choca el índice, sea cual sea el aislamiento).
--  * Una factura deja de valer si ARCA la rechaza, se descarta, quedó en un ambiente que su punto de venta dejó, o la acreditan por completo notas de crédito AUTORIZADAS: la misma regla que
--    `motivoDeNoVigencia` (`fiscal/dominio/acreditacion.ts`); `facturacion-de-estadia-vinculo.test.ts` compara las dos. Nunca vuelve a valer, así que no hay que "liberar" nada.
--  * Un cargo con factura vigente no se anula (`cargo_facturado_no_se_anula`; decisión del dueño, acta A-89).
--  * Es ADITIVA: tablas, funciones y disparadores nuevos; no toca filas. Reversión: `migraciones/reversiones/0301_revertir_factura_de_estadia.sql` (FRENA con datos).
DO $$
BEGIN
  IF to_regclass('public.cargo_de_folio') IS NULL OR to_regclass('public.comprobante') IS NULL THEN
    RAISE EXCEPTION '0301 necesita 0009 y 0214 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.facturacion_de_estadia') IS NOT NULL OR to_regclass('public.cargo_facturado') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de 0301 ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE facturacion_de_estadia (
  id             uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  folio_id       uuid NOT NULL,
  estadia_id     uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  huella         text NOT NULL,
  hecha_por      uuid NOT NULL,
  hecha_en       timestamptz NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT facturacion_de_estadia_pkey PRIMARY KEY (id),
  CONSTRAINT facturacion_id_empresa_estadia_uk UNIQUE (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT facturacion_comprobante_uk UNIQUE (empresa_id, comprobante_id),
  CONSTRAINT facturacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT facturacion_vinculo_fkey FOREIGN KEY (empresa_id, folio_id, estadia_id) REFERENCES vinculo_folio_estadia (empresa_id, folio_id, estadia_id),
  CONSTRAINT facturacion_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT facturacion_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante (id, empresa_id),
  CONSTRAINT facturacion_hecha_por_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT facturacion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX facturacion_por_estadia_idx ON facturacion_de_estadia (empresa_id, estadia_id);

CREATE TABLE cargo_facturado (
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  facturacion_id uuid NOT NULL,
  folio_id       uuid NOT NULL,
  estadia_id     uuid NOT NULL,
  cargo_id       uuid NOT NULL,
  vuelta         integer NOT NULL,                 -- la fija la base: cuántas facturas tuvo ya esta noche, más una
  origen_del_tipo text,                            -- solo en las noches; en un consumo queda vacío
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cargo_facturado_pkey PRIMARY KEY (empresa_id, facturacion_id, cargo_id),
  CONSTRAINT cargo_facturado_un_vigente_uk UNIQUE (empresa_id, cargo_id, vuelta),
  CONSTRAINT cargo_facturado_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cargo_facturado_facturacion_fkey FOREIGN KEY (facturacion_id, empresa_id, folio_id, estadia_id) REFERENCES facturacion_de_estadia (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT cargo_facturado_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT cargo_facturado_cargo_fkey FOREIGN KEY (cargo_id, empresa_id, folio_id) REFERENCES cargo_de_folio (id, empresa_id, folio_id),
  CONSTRAINT cargo_facturado_tipo_ck CHECK (origen_del_tipo IN ('ELEGIDO', 'VENDIDO', 'HABITACION', 'SIN_TIPO'))
);

-- La regla de «esta factura sigue valiendo» (ver arriba). SECURITY INVOKER: la RLS de quien pregunta manda.
CREATE FUNCTION factura_de_estadia_sigue_valiendo(p_empresa uuid, p_comprobante uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT c.estado NOT IN ('RECHAZADO', 'DESCARTADO')
     AND c.ambiente = v.ambiente
     AND COALESCE((SELECT sum(n.total) FROM public.comprobante n
                    WHERE n.empresa_id = c.empresa_id AND n.comprobante_asociado_id = c.id
                      AND n.clase = 'NOTA_CREDITO' AND n.estado = 'AUTORIZADO'), 0) < c.total
    FROM public.comprobante c
    JOIN public.punto_de_venta v ON v.id = c.punto_de_venta_id AND v.empresa_id = c.empresa_id
   WHERE c.id = p_comprobante AND c.empresa_id = p_empresa
$$;

CREATE FUNCTION facturacion_de_estadia_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura de la estadía la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA'
       AND c.origen_tipo IN ('ESTADIA', 'REEMISION_DE_ESTADIA') AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura es la que se pidió para esta facturación' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_de_su_comprobante';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cargo_facturado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cargo public.cargo_de_folio%ROWTYPE;
BEGIN
  -- Con `read committed` una anulación `serializable` simultánea no vería esta factura: el alta exige serializable.
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'facturar noches exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'cargo_facturado_aislamiento';
  END IF;
  -- CONTRATO: quien factura inserta sus cargos ORDENADOS por `cargo_id`. Esta fila se toma FOR UPDATE; dos facturas con cargos en común y distinto orden se trabarían entre sí (40P01).
  -- Un 40001 o 40P01 se reintenta: la clave de la facturación hace seguro repetir.
  -- La noche se toma: anularla a la vez espera, o esta espera a la anulación.
  SELECT * INTO v_cargo FROM public.cargo_de_folio c
   WHERE c.id = NEW.cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id FOR UPDATE;
  IF NOT FOUND OR v_cargo.estadia_id <> NEW.estadia_id OR v_cargo.origen NOT IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA', 'CONSUMO')
     OR v_cargo.anula_cargo_id IS NOT NULL OR v_cargo.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'se factura un cargo vivo de la cuenta de esa estadía' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_de_su_noche';
  END IF;
  IF (v_cargo.origen = 'CONSUMO') <> (NEW.origen_del_tipo IS NULL) THEN
    RAISE EXCEPTION 'el origen del tipo va en las noches y no en los consumos' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_tipo_ck';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.cargo_facturado cf
      JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id
       AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'ese cargo ya está facturado' USING ERRCODE = '23505', CONSTRAINT = 'cargo_facturado_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.cargo_facturado cf WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id;
  RETURN NEW;
END
$$;

-- Al confirmar: la facturación cubre cargos y suman exactamente lo que dice la factura.
CREATE FUNCTION facturacion_de_estadia_verificar_total() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_facturacion uuid;
  v_suma numeric;
  v_total numeric;
BEGIN
  IF TG_TABLE_NAME = 'facturacion_de_estadia' THEN
    v_facturacion := NEW.id;
  ELSE
    v_facturacion := NEW.facturacion_id;
  END IF;
  SELECT sum(c.importe) INTO v_suma FROM public.cargo_facturado cf
    JOIN public.cargo_de_folio c ON c.id = cf.cargo_id AND c.empresa_id = cf.empresa_id
   WHERE cf.empresa_id = NEW.empresa_id AND cf.facturacion_id = v_facturacion;
  SELECT m.total INTO v_total FROM public.facturacion_de_estadia f
    JOIN public.comprobante m ON m.id = f.comprobante_id AND m.empresa_id = f.empresa_id
   WHERE f.empresa_id = NEW.empresa_id AND f.id = v_facturacion;
  IF v_suma IS NULL OR v_suma IS DISTINCT FROM v_total THEN
    RAISE EXCEPTION 'los cargos facturados suman el total de la factura' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_total_de_sus_noches';
  END IF;
  RETURN NULL;
END
$$;

-- El freno: anular un cargo es cargar su inverso, y con factura vigente no se puede.
CREATE FUNCTION cargo_facturado_frenar_anulacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.cargo_de_folio c WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.cargo_facturado cf
      JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.anula_cargo_id
       AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'un cargo facturado no se anula' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_no_se_anula';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER facturacion_alta BEFORE INSERT ON facturacion_de_estadia FOR EACH ROW EXECUTE FUNCTION facturacion_de_estadia_validar_alta();
CREATE TRIGGER facturacion_solo_insercion BEFORE UPDATE ON facturacion_de_estadia FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER facturacion_sin_borrado BEFORE DELETE ON facturacion_de_estadia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER facturacion_sin_truncate BEFORE TRUNCATE ON facturacion_de_estadia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cargo_facturado_alta BEFORE INSERT ON cargo_facturado FOR EACH ROW EXECUTE FUNCTION cargo_facturado_validar_alta();
CREATE TRIGGER cargo_facturado_solo_insercion BEFORE UPDATE ON cargo_facturado FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cargo_facturado_sin_borrado BEFORE DELETE ON cargo_facturado FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cargo_facturado_sin_truncate BEFORE TRUNCATE ON cargo_facturado FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER facturacion_con_su_total AFTER INSERT ON facturacion_de_estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION facturacion_de_estadia_verificar_total();
CREATE CONSTRAINT TRIGGER cargo_facturado_con_su_total AFTER INSERT ON cargo_facturado
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION facturacion_de_estadia_verificar_total();
CREATE TRIGGER cargo_de_folio_facturado BEFORE INSERT ON cargo_de_folio
  FOR EACH ROW WHEN (NEW.anula_cargo_id IS NOT NULL) EXECUTE FUNCTION cargo_facturado_frenar_anulacion();

REVOKE ALL ON facturacion_de_estadia, cargo_facturado FROM PUBLIC;
REVOKE ALL ON FUNCTION factura_de_estadia_sigue_valiendo(uuid, uuid), facturacion_de_estadia_validar_alta(), cargo_facturado_validar_alta(),
  facturacion_de_estadia_verificar_total(), cargo_facturado_frenar_anulacion() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION factura_de_estadia_sigue_valiendo(uuid, uuid) TO pedernal_app;
GRANT SELECT ON facturacion_de_estadia, cargo_facturado TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, folio_id, estadia_id, comprobante_id, huella, hecha_por, hecha_en) ON facturacion_de_estadia TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, facturacion_id, folio_id, estadia_id, cargo_id, origen_del_tipo) ON cargo_facturado TO pedernal_app;

ALTER TABLE facturacion_de_estadia ENABLE ROW LEVEL SECURITY;
ALTER TABLE facturacion_de_estadia FORCE ROW LEVEL SECURITY;
ALTER TABLE cargo_facturado ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargo_facturado FORCE ROW LEVEL SECURITY;
CREATE POLICY facturacion_app_leer ON facturacion_de_estadia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY facturacion_app_alta ON facturacion_de_estadia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cargo_facturado_app_leer ON cargo_facturado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cargo_facturado_app_alta ON cargo_facturado FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
