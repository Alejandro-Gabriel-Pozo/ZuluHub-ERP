-- 0303_sena_en_la_factura: la factura de la SEÑA de una estadía y su descuento en la factura final (PR 0303 a; dueño 29/12/2026, actas A-103, A-104 y A-108).
--
--  * `factura_de_sena`: la factura de un cobro de seña (0259), por el importe cobrado. Su `id` lo elige la aplicación (idempotencia) y es el `origen_id` del comprobante. Un cobro tiene a lo sumo UNA que siga valiendo.
--  * `sena_descontada`: cuánto de cada seña facturada descontó cada facturación de estadía, renglón por renglón. Los renglones del comprobante se guardan NETOS (a ARCA van base e IVA pendientes por alícuota,
--    sin importes negativos); con esta tabla se imprime aparte «Anticipo recibido». Solo alta. Si la factura que descontó deja de valer, la seña vuelve a estar disponible sola.
--  * Una facturación de estadía puede quedar SIN comprobante cuando las señas facturadas cubren todo (no hay factura en cero): sus cargos figuran facturados mientras esas facturas de seña valgan.
--  * Topes de plata, garantizados acá: no se descuenta más que lo facturado y AUTORIZADO de cada seña (menos sus notas en trámite o autorizadas), y una nota de crédito de una factura de seña no puede llevarse
--    lo ya descontado.
--  * CAMBIA controles de 0301 SIN editarla (CREATE OR REPLACE): «total de la factura = suma de los cargos» pasa a «cargos − seña descontada», y «la factura sigue valiendo» pasa a preguntarse por la facturación.
--    Las facturas existentes (sin descuentos) dan el mismo resultado.
--  * Es aditiva: no toca filas. Reversión: `migraciones/reversiones/0303_revertir_sena_en_la_factura.sql` (FRENA con datos).
DO $$
BEGIN
  IF to_regclass('public.cobro_de_reserva') IS NULL OR to_regclass('public.facturacion_de_estadia') IS NULL OR to_regclass('public.cargo_facturado') IS NULL
     OR to_regprocedure('public.factura_de_estadia_sigue_valiendo(uuid, uuid)') IS NULL OR to_regprocedure('public.cargo_en_factura_del_sistema(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '0303 necesita 0259, 0300, 0301 y 0302 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_de_sena') IS NOT NULL OR to_regclass('public.sena_descontada') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de 0303 ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
ALTER TABLE comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'ESTADIA', 'REEMISION_DE_ESTADIA',
   'SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA'));

ALTER TABLE cobro_de_reserva ADD CONSTRAINT cobro_de_reserva_de_su_estadia_uk UNIQUE (id, empresa_id, estadia_id);

CREATE TABLE factura_de_sena (
  id             uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  estadia_id     uuid NOT NULL,
  cobro_id       uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  alicuota       text,                             -- la que eligió quien facturó; vacía en letra C
  vuelta         integer NOT NULL,                 -- la fija la base: cuántas facturas tuvo ya este cobro, más una
  huella         text NOT NULL,
  hecha_por      uuid NOT NULL,
  hecha_en       timestamptz NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT factura_de_sena_pkey PRIMARY KEY (id),
  CONSTRAINT factura_de_sena_comprobante_uk UNIQUE (empresa_id, comprobante_id),
  CONSTRAINT factura_de_sena_un_vigente_uk UNIQUE (empresa_id, cobro_id, vuelta),
  CONSTRAINT factura_de_sena_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT factura_de_sena_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT factura_de_sena_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, estadia_id),
  CONSTRAINT factura_de_sena_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante (id, empresa_id),
  CONSTRAINT factura_de_sena_hecha_por_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT factura_de_sena_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX factura_de_sena_por_estadia_idx ON factura_de_sena (empresa_id, estadia_id);

CREATE TABLE sena_descontada (
  empresa_id     uuid NOT NULL,
  facturacion_id uuid NOT NULL,
  folio_id       uuid NOT NULL,
  estadia_id     uuid NOT NULL,
  cobro_id       uuid NOT NULL,
  posicion       smallint NOT NULL,                -- el renglón del comprobante que se redujo; 0 = facturación sin comprobante
  importe        numeric(18, 2) NOT NULL,
  vuelta         integer NOT NULL,                 -- la fija la base: dos descuentos a la vez de la misma seña calculan el mismo número y choca el índice
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sena_descontada_pkey PRIMARY KEY (empresa_id, facturacion_id, cobro_id, posicion),
  CONSTRAINT sena_descontada_vuelta_uk UNIQUE (empresa_id, cobro_id, vuelta),
  CONSTRAINT sena_descontada_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT sena_descontada_facturacion_fkey FOREIGN KEY (facturacion_id, empresa_id, folio_id, estadia_id) REFERENCES facturacion_de_estadia (id, empresa_id, folio_id, estadia_id),
  CONSTRAINT sena_descontada_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, estadia_id),
  CONSTRAINT sena_descontada_posicion_ck CHECK (posicion BETWEEN 0 AND 200),
  CONSTRAINT sena_descontada_importe_ck CHECK (importe > 0)
);
CREATE INDEX sena_descontada_por_estadia_idx ON sena_descontada (empresa_id, estadia_id);

ALTER TABLE facturacion_de_estadia ALTER COLUMN comprobante_id DROP NOT NULL;

-- Cuánto de una seña está facturado y en firme: solo facturas AUTORIZADAS que sigan valiendo, menos sus notas de crédito que no hayan sido rechazadas ni descartadas.
CREATE FUNCTION sena_facturada_en_firme(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT COALESCE(sum(c.total - COALESCE((SELECT sum(n.total) FROM public.comprobante n
                                           WHERE n.empresa_id = c.empresa_id AND n.comprobante_asociado_id = c.id
                                             AND n.clase = 'NOTA_CREDITO' AND n.estado NOT IN ('RECHAZADO', 'DESCARTADO')), 0)), 0)
    FROM public.factura_de_sena f
    JOIN public.comprobante c ON c.id = f.comprobante_id AND c.empresa_id = f.empresa_id
   WHERE f.empresa_id = p_empresa AND f.cobro_id = p_cobro AND c.estado = 'AUTORIZADO'
     AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
$$;

-- «Esta facturación sigue valiendo»: con comprobante, la regla de 0301; sin comprobante (la seña cubrió todo), mientras cada seña que la cubre siga teniendo su factura.
CREATE FUNCTION facturacion_de_estadia_sigue_valiendo(p_empresa uuid, p_facturacion uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN f.comprobante_id IS NOT NULL THEN public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
    ELSE NOT EXISTS (
      SELECT 1 FROM public.sena_descontada d
       WHERE d.empresa_id = f.empresa_id AND d.facturacion_id = f.id
         AND NOT EXISTS (
           SELECT 1 FROM public.factura_de_sena s
            WHERE s.empresa_id = d.empresa_id AND s.cobro_id = d.cobro_id AND public.factura_de_estadia_sigue_valiendo(s.empresa_id, s.comprobante_id)))
    END
    FROM public.facturacion_de_estadia f
   WHERE f.empresa_id = p_empresa AND f.id = p_facturacion
$$;

CREATE FUNCTION sena_descontada_vigente(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT COALESCE(sum(d.importe), 0) FROM public.sena_descontada d
   WHERE d.empresa_id = p_empresa AND d.cobro_id = p_cobro
     AND public.facturacion_de_estadia_sigue_valiendo(d.empresa_id, d.facturacion_id)
$$;

CREATE FUNCTION factura_de_sena_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobrado numeric;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'facturar una seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'factura_de_sena_aislamiento';
  END IF;
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura de la seña la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_persona_del_contexto';
  END IF;
  -- La estadía se toma: facturar, descontar y acreditar la seña de una estadía se ponen en fila.
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT m.importe INTO v_cobrado FROM public.cobro_de_reserva c
    JOIN public.movimiento_de_dinero m ON m.empresa_id = c.empresa_id AND m.id = c.ingreso_id
   WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.cobro_id AND c.estadia_id = NEW.estadia_id;
  IF EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = NEW.empresa_id AND a.cobro_id = NEW.cobro_id) THEN
    RAISE EXCEPTION 'no se factura una seña anulada' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_cobro_anulado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA' AND c.total = v_cobrado
       AND c.origen_tipo IN ('SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA') AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura de la seña es la que se pidió, por el importe cobrado' USING ERRCODE = '23514', CONSTRAINT = 'factura_de_sena_de_su_cobro';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_sena f
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'esa seña ya está facturada' USING ERRCODE = '23505', CONSTRAINT = 'factura_de_sena_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.factura_de_sena f WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id;
  RETURN NEW;
END
$$;

-- Una seña con factura que sigue valiendo no se anula (0288): quedaría plata devuelta con su factura y su IVA en pie. Antes va la nota de crédito.
CREATE FUNCTION anulacion_de_sena_facturada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.factura_de_sena f
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'la seña tiene una factura: antes va su nota de crédito' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_con_factura';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION sena_descontada_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'descontar una seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'sena_descontada_aislamiento';
  END IF;
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  -- Dueño, 29/12/2026: la seña se descuenta solo en una factura al mismo receptor que la factura de la seña (tipo y número de documento).
  -- Si la seña cubre todo no hay comprobante final contra el que comparar: ahí lo exige el caso de uso.
  IF EXISTS (
    SELECT 1
      FROM public.factura_de_sena f
      JOIN public.comprobante s ON s.id = f.comprobante_id AND s.empresa_id = f.empresa_id
      JOIN public.facturacion_de_estadia fe ON fe.empresa_id = f.empresa_id AND fe.id = NEW.facturacion_id
      JOIN public.comprobante k ON k.id = fe.comprobante_id AND k.empresa_id = fe.empresa_id
     WHERE f.empresa_id = NEW.empresa_id AND f.cobro_id = NEW.cobro_id AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
       AND (s.receptor_documento_tipo, s.receptor_documento_numero) IS DISTINCT FROM (k.receptor_documento_tipo, k.receptor_documento_numero)
  ) THEN
    RAISE EXCEPTION 'la seña se descuenta solo en una factura al mismo receptor' USING ERRCODE = '23514', CONSTRAINT = 'sena_descontada_mismo_receptor';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.sena_descontada d WHERE d.empresa_id = NEW.empresa_id AND d.cobro_id = NEW.cobro_id;
  RETURN NEW;
END
$$;

CREATE FUNCTION sena_descontada_verificar_tope() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF public.sena_descontada_vigente(NEW.empresa_id, NEW.cobro_id) > public.sena_facturada_en_firme(NEW.empresa_id, NEW.cobro_id) THEN
    RAISE EXCEPTION 'no se descuenta más que lo facturado de la seña' USING ERRCODE = '23514', CONSTRAINT = 'sena_descontada_hasta_lo_facturado';
  END IF;
  RETURN NULL;
END
$$;

-- Una nota de crédito de una factura de seña no puede llevarse lo que ya descontó una factura final.
CREATE FUNCTION nota_de_sena_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_sena public.factura_de_sena%ROWTYPE;
  v_total numeric;
  v_notas numeric;
BEGIN
  SELECT * INTO v_sena FROM public.factura_de_sena f WHERE f.empresa_id = NEW.empresa_id AND f.comprobante_id = NEW.comprobante_asociado_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'acreditar una factura de seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'nota_de_sena_aislamiento';
  END IF;
  PERFORM 1 FROM public.estadia e WHERE e.id = v_sena.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT c.total INTO v_total FROM public.comprobante c WHERE c.id = v_sena.comprobante_id AND c.empresa_id = NEW.empresa_id;
  SELECT COALESCE(sum(n.total), 0) INTO v_notas FROM public.comprobante n
   WHERE n.empresa_id = NEW.empresa_id AND n.comprobante_asociado_id = v_sena.comprobante_id AND n.clase = 'NOTA_CREDITO' AND n.estado NOT IN ('RECHAZADO', 'DESCARTADO');
  IF v_notas + NEW.total > v_total - public.sena_descontada_vigente(NEW.empresa_id, v_sena.cobro_id) THEN
    RAISE EXCEPTION 'la nota no puede llevarse seña que ya descontó una factura' USING ERRCODE = '23514', CONSTRAINT = 'nota_de_sena_hasta_lo_no_descontado';
  END IF;
  RETURN NEW;
END
$$;

-- Los tres controles de 0301, ahora sabiendo de señas. Mismo nombre y mismos disparadores: 0301 no se edita.
CREATE OR REPLACE FUNCTION facturacion_de_estadia_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura de la estadía la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_persona_del_contexto';
  END IF;
  IF NEW.comprobante_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA'
       AND c.origen_tipo IN ('ESTADIA', 'REEMISION_DE_ESTADIA') AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura es la que se pidió para esta facturación' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_de_su_comprobante';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION cargo_facturado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cargo public.cargo_de_folio%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'facturar noches exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'cargo_facturado_aislamiento';
  END IF;
  -- CONTRATO (0301): quien factura inserta sus cargos ORDENADOS por `cargo_id`.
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
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id
       AND public.facturacion_de_estadia_sigue_valiendo(cf.empresa_id, cf.facturacion_id)
  ) THEN
    RAISE EXCEPTION 'ese cargo ya está facturado' USING ERRCODE = '23505', CONSTRAINT = 'cargo_facturado_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.cargo_facturado cf WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION cargo_facturado_frenar_anulacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.cargo_de_folio c WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.cargo_facturado cf
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.anula_cargo_id
       AND public.facturacion_de_estadia_sigue_valiendo(cf.empresa_id, cf.facturacion_id)
  ) THEN
    RAISE EXCEPTION 'un cargo facturado no se anula' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_no_se_anula';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION facturacion_de_estadia_verificar_total() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_facturacion uuid;
  v_suma numeric;
  v_descontado numeric;
  v_total numeric;
  v_comprobante uuid;
BEGIN
  IF TG_TABLE_NAME = 'facturacion_de_estadia' THEN
    v_facturacion := NEW.id;
  ELSE
    v_facturacion := NEW.facturacion_id;
  END IF;
  SELECT sum(c.importe) INTO v_suma FROM public.cargo_facturado cf
    JOIN public.cargo_de_folio c ON c.id = cf.cargo_id AND c.empresa_id = cf.empresa_id
   WHERE cf.empresa_id = NEW.empresa_id AND cf.facturacion_id = v_facturacion;
  SELECT COALESCE(sum(d.importe), 0) INTO v_descontado FROM public.sena_descontada d
   WHERE d.empresa_id = NEW.empresa_id AND d.facturacion_id = v_facturacion;
  SELECT f.comprobante_id, m.total INTO v_comprobante, v_total FROM public.facturacion_de_estadia f
    LEFT JOIN public.comprobante m ON m.id = f.comprobante_id AND m.empresa_id = f.empresa_id
   WHERE f.empresa_id = NEW.empresa_id AND f.id = v_facturacion;
  -- Sin comprobante solo cuando la seña cubre todo; con comprobante, este dice los cargos menos la seña.
  IF v_suma IS NULL OR v_suma - v_descontado IS DISTINCT FROM (CASE WHEN v_comprobante IS NULL THEN 0 ELSE v_total END) THEN
    RAISE EXCEPTION 'los cargos facturados menos la seña suman el total de la factura' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_total_de_sus_noches';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER factura_de_sena_alta BEFORE INSERT ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION factura_de_sena_validar_alta();
CREATE TRIGGER factura_de_sena_solo_insercion BEFORE UPDATE ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER factura_de_sena_sin_borrado BEFORE DELETE ON factura_de_sena FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER factura_de_sena_sin_truncate BEFORE TRUNCATE ON factura_de_sena FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER anulacion_de_cobro_de_reserva_sena_facturada BEFORE INSERT ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION anulacion_de_sena_facturada();
CREATE TRIGGER sena_descontada_alta BEFORE INSERT ON sena_descontada FOR EACH ROW EXECUTE FUNCTION sena_descontada_validar_alta();
CREATE TRIGGER sena_descontada_solo_insercion BEFORE UPDATE ON sena_descontada FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER sena_descontada_sin_borrado BEFORE DELETE ON sena_descontada FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER sena_descontada_sin_truncate BEFORE TRUNCATE ON sena_descontada FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER sena_descontada_con_tope AFTER INSERT ON sena_descontada
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sena_descontada_verificar_tope();
CREATE CONSTRAINT TRIGGER sena_descontada_con_su_total AFTER INSERT ON sena_descontada
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION facturacion_de_estadia_verificar_total();
CREATE TRIGGER comprobante_nota_de_sena BEFORE INSERT ON comprobante
  FOR EACH ROW WHEN (NEW.clase = 'NOTA_CREDITO' AND NEW.comprobante_asociado_id IS NOT NULL) EXECUTE FUNCTION nota_de_sena_validar_alta();

REVOKE ALL ON factura_de_sena, sena_descontada FROM PUBLIC;
REVOKE ALL ON FUNCTION sena_facturada_en_firme(uuid, uuid), facturacion_de_estadia_sigue_valiendo(uuid, uuid), sena_descontada_vigente(uuid, uuid),
  factura_de_sena_validar_alta(), sena_descontada_validar_alta(), sena_descontada_verificar_tope(), nota_de_sena_validar_alta(), anulacion_de_sena_facturada() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sena_facturada_en_firme(uuid, uuid), facturacion_de_estadia_sigue_valiendo(uuid, uuid), sena_descontada_vigente(uuid, uuid) TO pedernal_app;
GRANT SELECT ON factura_de_sena, sena_descontada TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cobro_id, comprobante_id, alicuota, huella, hecha_por, hecha_en) ON factura_de_sena TO pedernal_app;
GRANT INSERT (empresa_id, facturacion_id, folio_id, estadia_id, cobro_id, posicion, importe) ON sena_descontada TO pedernal_app;

ALTER TABLE factura_de_sena ENABLE ROW LEVEL SECURITY;
ALTER TABLE factura_de_sena FORCE ROW LEVEL SECURITY;
ALTER TABLE sena_descontada ENABLE ROW LEVEL SECURITY;
ALTER TABLE sena_descontada FORCE ROW LEVEL SECURITY;
CREATE POLICY factura_de_sena_app_leer ON factura_de_sena FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY factura_de_sena_app_alta ON factura_de_sena FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY sena_descontada_app_leer ON sena_descontada FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY sena_descontada_app_alta ON sena_descontada FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- La factura T (0302) pregunta si el cargo está en una factura del sistema: desde acá, con la misma regla que el resto («la facturación sigue valiendo»), incluida la que la seña cubrió entera.
CREATE OR REPLACE FUNCTION cargo_en_factura_del_sistema(p_empresa uuid, p_cargo uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT EXISTS (SELECT 1 FROM public.cargo_facturado cf
                  WHERE cf.empresa_id = p_empresa AND cf.cargo_id = p_cargo
                    AND public.facturacion_de_estadia_sigue_valiendo(cf.empresa_id, cf.facturacion_id))
$$;
