-- 0302_factura_t_a_la_estadia: vincular a una estadía la factura T hecha en ARCA y cargada en «Comprobantes de venta», y que esa factura se pueda cargar a mano (actas A-79, A-82 y A-91; DEC-FIS-079, DEC-CVC-060).
--
--  * `factura_t_de_estadia`: la T vinculada a una estadía. Su `id` lo elige la aplicación (idempotencia). `noche_en_factura_t`: qué noches cubre. `quita_de_factura_t`: «Quitar la T vinculada»
--    (no se borra nada: la quita es un registro nuevo y el vínculo deja de valer). Las tres son de solo alta.
--  * Vale mientras no tenga quita. Una estadía tiene a lo sumo una T vigente y una T está en una sola estadía (SUPUESTO, DEC-FIS-131).
--  * La MISMA noche no queda en la T y en una factura del sistema (ni a la vez): lo frenan disparadores de los dos lados, con transacciones serializables y la noche tomada.
--  * Con la T vigente la noche no se anula, y el comprobante no se anula (primero «Quitar») ni pasa a «a cuenta» (duplicaría la deuda que ya está en la cuenta de la estadía).
--  * Carga manual de la factura T: su total trae descontado el IVA que se le devuelve al turista (`reintegro`); para una manual T, total = neto + no gravado + exento + IVA − reintegro, y el reintegro no supera el IVA.
--  * No reemplaza ninguna función de 0301. Es aditiva: no toca filas. Reversión: `migraciones/reversiones/0302_revertir_factura_t_a_la_estadia.sql` (FRENA con datos).
DO $$
BEGIN
  IF to_regclass('public.cargo_facturado') IS NULL OR to_regclass('public.comprobante_de_venta_cargado') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_venta_cargado' AND column_name = 'reintegro') THEN
    RAISE EXCEPTION '0302 necesita 0154, 0166 y 0301 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_t_de_estadia') IS NOT NULL OR to_regclass('public.noche_en_factura_t') IS NOT NULL OR to_regclass('public.quita_de_factura_t') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de 0302 ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE factura_t_de_estadia (
  id                     uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia
  empresa_id             uuid NOT NULL,
  sucursal_id            uuid NOT NULL,
  folio_id               uuid NOT NULL,
  estadia_id             uuid NOT NULL,
  comprobante_cargado_id uuid NOT NULL,
  vuelta_de_estadia      integer NOT NULL,                 -- las dos vueltas las fija la base: cuántos vínculos tuvo ya, más uno
  vuelta_de_comprobante  integer NOT NULL,
  huella                 text NOT NULL,
  hecha_por              uuid NOT NULL,
  hecha_en               timestamptz NOT NULL,
  creado_en              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT factura_t_de_estadia_pkey PRIMARY KEY (id),
  CONSTRAINT factura_t_id_empresa_uk UNIQUE (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT factura_t_una_por_estadia UNIQUE (empresa_id, estadia_id, vuelta_de_estadia),
  CONSTRAINT factura_t_en_una_estadia UNIQUE (empresa_id, comprobante_cargado_id, vuelta_de_comprobante),
  CONSTRAINT factura_t_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT factura_t_vinculo_fkey FOREIGN KEY (empresa_id, folio_id, estadia_id) REFERENCES vinculo_folio_estadia (empresa_id, folio_id, estadia_id),
  CONSTRAINT factura_t_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT factura_t_comprobante_fkey FOREIGN KEY (comprobante_cargado_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT factura_t_hecha_por_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT factura_t_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);

CREATE TABLE noche_en_factura_t (
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  vinculo_id  uuid NOT NULL,
  folio_id    uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  cargo_id    uuid NOT NULL,
  vuelta      integer NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT noche_en_factura_t_pkey PRIMARY KEY (empresa_id, vinculo_id, cargo_id),
  CONSTRAINT noche_en_factura_t_un_vigente_uk UNIQUE (empresa_id, cargo_id, vuelta),
  CONSTRAINT noche_en_factura_t_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT noche_en_factura_t_vinculo_fkey FOREIGN KEY (vinculo_id, empresa_id, folio_id, estadia_id) REFERENCES factura_t_de_estadia (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT noche_en_factura_t_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT noche_en_factura_t_cargo_fkey FOREIGN KEY (cargo_id, empresa_id, folio_id) REFERENCES cargo_de_folio (id, empresa_id, folio_id)
);

CREATE TABLE quita_de_factura_t (
  empresa_id  uuid NOT NULL,
  vinculo_id  uuid NOT NULL,
  folio_id    uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  motivo      text NOT NULL,
  quitada_por uuid NOT NULL,
  quitada_en  timestamptz NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quita_de_factura_t_pkey PRIMARY KEY (empresa_id, vinculo_id),
  CONSTRAINT quita_de_factura_t_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT quita_de_factura_t_vinculo_fkey FOREIGN KEY (vinculo_id, empresa_id, folio_id, estadia_id) REFERENCES factura_t_de_estadia (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT quita_de_factura_t_persona_fkey FOREIGN KEY (quitada_por) REFERENCES persona (id),
  CONSTRAINT quita_de_factura_t_motivo_ck CHECK (motivo IN ('VINCULADA_POR_ERROR'))
);

-- Todas SECURITY INVOKER: la RLS de quien pregunta manda.
CREATE FUNCTION factura_t_vigente(p_empresa uuid, p_vinculo uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT NOT EXISTS (SELECT 1 FROM public.quita_de_factura_t q WHERE q.empresa_id = p_empresa AND q.vinculo_id = p_vinculo)
$$;

CREATE FUNCTION cargo_en_factura_t(p_empresa uuid, p_cargo uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT EXISTS (SELECT 1 FROM public.noche_en_factura_t n
                  WHERE n.empresa_id = p_empresa AND n.cargo_id = p_cargo AND public.factura_t_vigente(n.empresa_id, n.vinculo_id))
$$;

-- El cargo está en una factura del SISTEMA que sigue valiendo (0301). Sin comprobante (la migración de las señas lo vuelve opcional) cuenta como facturado: ante la duda, cierra.
-- Quien cambie qué significa «seguir valiendo» una facturación reemplaza ESTA función.
CREATE FUNCTION cargo_en_factura_del_sistema(p_empresa uuid, p_cargo uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT EXISTS (SELECT 1 FROM public.cargo_facturado cf
                   JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
                  WHERE cf.empresa_id = p_empresa AND cf.cargo_id = p_cargo
                    AND (f.comprobante_id IS NULL OR public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)))
$$;

CREATE FUNCTION factura_t_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_c public.comprobante_de_venta_cargado%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'vincular una factura T exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'factura_t_aislamiento';
  END IF;
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la vincula la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'factura_t_persona_del_contexto';
  END IF;
  -- El comprobante se toma: vincular y anularlo a la vez se turnan.
  SELECT * INTO v_c FROM public.comprobante_de_venta_cargado c WHERE c.id = NEW.comprobante_cargado_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT FOUND OR v_c.tipo <> 'FACTURA_T' OR v_c.estado = 'ANULADO' OR v_c.sucursal_id <> NEW.sucursal_id OR v_c.a_cuenta THEN
    RAISE EXCEPTION 'se vincula una factura T vigente de esa sucursal que no esté a cuenta' USING ERRCODE = '23514', CONSTRAINT = 'factura_t_de_su_comprobante';
  END IF;
  IF EXISTS (SELECT 1 FROM public.factura_t_de_estadia v
              WHERE v.empresa_id = NEW.empresa_id AND v.estadia_id = NEW.estadia_id AND public.factura_t_vigente(v.empresa_id, v.id)) THEN
    RAISE EXCEPTION 'la estadía ya tiene una factura T' USING ERRCODE = '23505', CONSTRAINT = 'factura_t_una_por_estadia';
  END IF;
  IF EXISTS (SELECT 1 FROM public.factura_t_de_estadia v
              WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_cargado_id = NEW.comprobante_cargado_id AND public.factura_t_vigente(v.empresa_id, v.id)) THEN
    RAISE EXCEPTION 'esa factura T ya está vinculada' USING ERRCODE = '23505', CONSTRAINT = 'factura_t_en_una_estadia';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta_de_estadia FROM public.factura_t_de_estadia v WHERE v.empresa_id = NEW.empresa_id AND v.estadia_id = NEW.estadia_id;
  SELECT count(*) + 1 INTO NEW.vuelta_de_comprobante FROM public.factura_t_de_estadia v WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_cargado_id = NEW.comprobante_cargado_id;
  RETURN NEW;
END
$$;

CREATE FUNCTION noche_en_factura_t_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cargo public.cargo_de_folio%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'vincular una factura T exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'factura_t_aislamiento';
  END IF;
  -- Las noches entran en la MISMA transacción que su vínculo: después no se agregan.
  IF NOT EXISTS (SELECT 1 FROM public.factura_t_de_estadia v WHERE v.id = NEW.vinculo_id AND v.empresa_id = NEW.empresa_id AND v.creado_en = now()) THEN
    RAISE EXCEPTION 'las noches entran con su vínculo' USING ERRCODE = '23514', CONSTRAINT = 'noche_en_factura_t_de_su_vinculo';
  END IF;
  -- CONTRATO (el de 0301): quien vincula inserta sus noches ORDENADAS por `cargo_id`.
  SELECT * INTO v_cargo FROM public.cargo_de_folio c
   WHERE c.id = NEW.cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id FOR UPDATE;
  IF NOT FOUND OR v_cargo.estadia_id <> NEW.estadia_id OR v_cargo.origen NOT IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA')
     OR v_cargo.anula_cargo_id IS NOT NULL OR v_cargo.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'la factura T lleva noches vivas de esa estadía' USING ERRCODE = '23514', CONSTRAINT = 'noche_en_factura_t_de_su_estadia';
  END IF;
  IF public.cargo_en_factura_t(NEW.empresa_id, NEW.cargo_id) OR public.cargo_en_factura_del_sistema(NEW.empresa_id, NEW.cargo_id) THEN
    RAISE EXCEPTION 'esa noche ya está facturada' USING ERRCODE = '23505', CONSTRAINT = 'noche_en_factura_t_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.noche_en_factura_t n WHERE n.empresa_id = NEW.empresa_id AND n.cargo_id = NEW.cargo_id;
  RETURN NEW;
END
$$;

CREATE FUNCTION factura_t_verificar_noches() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.noche_en_factura_t n WHERE n.empresa_id = NEW.empresa_id AND n.vinculo_id = NEW.id) THEN
    RAISE EXCEPTION 'el vínculo cubre al menos una noche' USING ERRCODE = '23514', CONSTRAINT = 'factura_t_con_noches';
  END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION quita_de_factura_t_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'quitar una factura T exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'factura_t_aislamiento';
  END IF;
  IF NEW.quitada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la quita la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'factura_t_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- Lado de la factura del sistema: un cargo con T vigente no entra. Usa el mismo nombre que «ya está facturado» de 0301: para quien factura es exactamente eso.
CREATE FUNCTION cargo_facturado_frenar_con_factura_t() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.cargo_de_folio c WHERE c.id = NEW.cargo_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF public.cargo_en_factura_t(NEW.empresa_id, NEW.cargo_id) THEN
    RAISE EXCEPTION 'ese cargo ya está facturado' USING ERRCODE = '23505', CONSTRAINT = 'cargo_facturado_un_vigente_uk';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION noche_en_factura_t_frenar_anulacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.cargo_de_folio c WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF public.cargo_en_factura_t(NEW.empresa_id, NEW.anula_cargo_id) THEN
    RAISE EXCEPTION 'un cargo facturado no se anula' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_no_se_anula';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION comprobante_cargado_frenar_con_factura_t() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.factura_t_de_estadia v
              WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_cargado_id = NEW.id AND public.factura_t_vigente(v.empresa_id, v.id)) THEN
    RAISE EXCEPTION 'la factura T está vinculada a una estadía: primero se quita' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_cargado_con_factura_t';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER factura_t_alta BEFORE INSERT ON factura_t_de_estadia FOR EACH ROW EXECUTE FUNCTION factura_t_validar_alta();
CREATE TRIGGER factura_t_solo_insercion BEFORE UPDATE ON factura_t_de_estadia FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER factura_t_sin_borrado BEFORE DELETE ON factura_t_de_estadia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER factura_t_sin_truncate BEFORE TRUNCATE ON factura_t_de_estadia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER factura_t_con_noches AFTER INSERT ON factura_t_de_estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION factura_t_verificar_noches();
CREATE TRIGGER noche_en_factura_t_alta BEFORE INSERT ON noche_en_factura_t FOR EACH ROW EXECUTE FUNCTION noche_en_factura_t_validar_alta();
CREATE TRIGGER noche_en_factura_t_solo_insercion BEFORE UPDATE ON noche_en_factura_t FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER noche_en_factura_t_sin_borrado BEFORE DELETE ON noche_en_factura_t FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER noche_en_factura_t_sin_truncate BEFORE TRUNCATE ON noche_en_factura_t FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER quita_de_factura_t_alta BEFORE INSERT ON quita_de_factura_t FOR EACH ROW EXECUTE FUNCTION quita_de_factura_t_validar_alta();
CREATE TRIGGER quita_de_factura_t_solo_insercion BEFORE UPDATE ON quita_de_factura_t FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER quita_de_factura_t_sin_borrado BEFORE DELETE ON quita_de_factura_t FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER quita_de_factura_t_sin_truncate BEFORE TRUNCATE ON quita_de_factura_t FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cargo_facturado_factura_t BEFORE INSERT ON cargo_facturado FOR EACH ROW EXECUTE FUNCTION cargo_facturado_frenar_con_factura_t();
CREATE TRIGGER cargo_de_folio_en_factura_t BEFORE INSERT ON cargo_de_folio
  FOR EACH ROW WHEN (NEW.anula_cargo_id IS NOT NULL) EXECUTE FUNCTION noche_en_factura_t_frenar_anulacion();
CREATE TRIGGER comprobante_cargado_factura_t BEFORE UPDATE ON comprobante_de_venta_cargado
  FOR EACH ROW WHEN ((NEW.estado = 'ANULADO' AND OLD.estado <> 'ANULADO') OR (NEW.a_cuenta AND NOT OLD.a_cuenta)) EXECUTE FUNCTION comprobante_cargado_frenar_con_factura_t();

-- La factura T cargada a mano (A-82): como la importada, con el total ya descontado del IVA devuelto. Se sacan y se crean VALIDADAS en la misma transacción.
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_importado_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_importado_ck CHECK (
  origen = 'ARCA'
  OR (otros_tributos IS NULL AND iva_calculado IS NULL AND diferencia_de_cierre IS NULL AND diferencia_de_iva IS NULL AND NOT diferencia_con_arca
      AND receptor_tipo_documento IS NULL));
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_desglose_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
  (origen = 'MANUAL' AND (
     (estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO') AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (estado <> 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL
         AND total = neto_gravado + no_gravado + exento + iva - COALESCE(reintegro, 0) AND COALESCE(reintegro, 0) <= iva)))
  OR (origen = 'ARCA' AND (
     (neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL))));

REVOKE ALL ON factura_t_de_estadia, noche_en_factura_t, quita_de_factura_t FROM PUBLIC;
REVOKE ALL ON FUNCTION factura_t_vigente(uuid, uuid), cargo_en_factura_t(uuid, uuid), cargo_en_factura_del_sistema(uuid, uuid), factura_t_validar_alta(), noche_en_factura_t_validar_alta(),
  factura_t_verificar_noches(), quita_de_factura_t_validar_alta(), cargo_facturado_frenar_con_factura_t(), noche_en_factura_t_frenar_anulacion(), comprobante_cargado_frenar_con_factura_t() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION factura_t_vigente(uuid, uuid), cargo_en_factura_t(uuid, uuid), cargo_en_factura_del_sistema(uuid, uuid) TO pedernal_app;
GRANT SELECT ON factura_t_de_estadia, noche_en_factura_t, quita_de_factura_t TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, folio_id, estadia_id, comprobante_cargado_id, huella, hecha_por, hecha_en) ON factura_t_de_estadia TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, vinculo_id, folio_id, estadia_id, cargo_id) ON noche_en_factura_t TO pedernal_app;
GRANT INSERT (empresa_id, vinculo_id, folio_id, estadia_id, motivo, quitada_por, quitada_en) ON quita_de_factura_t TO pedernal_app;

ALTER TABLE factura_t_de_estadia ENABLE ROW LEVEL SECURITY;
ALTER TABLE factura_t_de_estadia FORCE ROW LEVEL SECURITY;
ALTER TABLE noche_en_factura_t ENABLE ROW LEVEL SECURITY;
ALTER TABLE noche_en_factura_t FORCE ROW LEVEL SECURITY;
ALTER TABLE quita_de_factura_t ENABLE ROW LEVEL SECURITY;
ALTER TABLE quita_de_factura_t FORCE ROW LEVEL SECURITY;
CREATE POLICY factura_t_app_leer ON factura_t_de_estadia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY factura_t_app_alta ON factura_t_de_estadia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY noche_en_factura_t_app_leer ON noche_en_factura_t FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY noche_en_factura_t_app_alta ON noche_en_factura_t FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY quita_de_factura_t_app_leer ON quita_de_factura_t FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY quita_de_factura_t_app_alta ON quita_de_factura_t FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
