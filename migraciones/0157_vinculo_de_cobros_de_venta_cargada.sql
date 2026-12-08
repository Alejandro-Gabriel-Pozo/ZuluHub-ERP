-- 0157: vínculo de un comprobante de venta cargado con los COBROS de caja (CVC-4a, DEC-CVC-002 y DEC-CVC-008). Solo AGREGA una tabla y relaja UN control del comprobante (ver 3).
--   1. Crea `vinculo_de_cobro_de_venta_cargada`: una fila por (comprobante, cobro) con el importe que el cobro cubre. El cobro es el de caja (`cobro`, 0027): sirve el de un ticket y el de un ingreso de dinero (PR-E1), que son el mismo
--      objeto. Un cobro está en A LO SUMO UN comprobante vigente (única parcial: dos vínculos a la vez al mismo cobro, gana uno). «Desvincular» no borra: marca la fila (quién, cuándo y por qué) y el cobro queda libre; volver a vincular es una fila nueva.
--   2. El vínculo solo une un comprobante REGISTRADO con un cobro de la MISMA empresa y de la MISMA sucursal (la de la caja donde entró), que no esté anulado, y no cubre más que el importe del cobro. Se valida en la base (BEFORE INSERT) con
--      el comprobante tomado FOR SHARE: anularlo y vincularlo a la vez se turnan. Anular el comprobante libera sus vínculos en la misma transacción (disparador); un comprobante anulado no cambia más.
--   3. DEC-CVC-001/008: el medio de pago se DERIVA de los cobros vinculados. `cvc_c_medio_pendiente_ck` (REGISTRADO ⇒ medio o a cuenta) se reemplaza por «un pendiente no lleva ni medio ni a cuenta»; que un REGISTRADO sin medio ni «a cuenta»
--      tenga al menos un cobro vinculado vigente lo verifica un disparador DIFERIDO al confirmar (así el comprobante y sus vínculos entran juntos o no entra nada, y no se puede dejar sin su último cobro sin darle un medio).
-- Lo que NO hace: no crea ni mueve ningún cobro ni movimiento de caja; no toca ninguna tabla de caja ni de ventas; un cobro que se anula DESPUÉS en caja sigue vinculado (el control lo informa; qué hacer lo decide el dueño: pregunta abierta del dueño sobre anular un ingreso ya vinculado, PR-E1).
-- Reglas (las de 0037/0154): sin SECURITY DEFINER; search_path fijo; nadie recibe DELETE ni TRUNCATE; INSERT y UPDATE por columna; RLS activa y FORZADA; toda única incluye empresa_id; claves foráneas compuestas; dinero numeric(18,2) acotado.
-- Moneda: todo es ARS. `movimiento_caja_moneda_ck` (0027) solo admite 'ARS' y el comprobante cargado es siempre ARS, así que `importe_cubierto` no lleva moneda ni hay nada que comparar; si caja admitiera otra moneda, este vínculo tendría que compararla (decisión de dinero).
-- Reversión: migraciones/reversiones/0157_revertir_vinculo_de_cobros_de_venta_cargada.sql (frena si hay vínculos o un registrado sin medio que dependa de ellos).
-- DEPENDE de 0027 (cobro, movimiento_caja, sesion_caja, caja), 0154 y 0156.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL OR to_regclass('public.cobro') IS NULL OR to_regclass('public.sesion_caja') IS NULL
     OR to_regclass('public.caja') IS NULL OR to_regclass('public.movimiento_caja') IS NULL THEN
    RAISE EXCEPTION 'el vínculo con cobros requiere 0027, 0154 y 0156 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NOT NULL THEN
    RAISE EXCEPTION 'vinculo_de_cobro_de_venta_cargada ya existe: la migración 0157 no se repite' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE vinculo_de_cobro_de_venta_cargada (
  id                       uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id               uuid NOT NULL REFERENCES empresa (id),
  comprobante_id           uuid NOT NULL,
  cobro_id                 uuid NOT NULL,                  -- el id del cobro ES el de su movimiento de caja (cobro.movimiento_id)
  importe_cubierto         numeric(18,2) NOT NULL CONSTRAINT vcvc_importe_ck CHECK (importe_cubierto > 0 AND importe_cubierto < 10000000000000000),
  vigente                  boolean NOT NULL DEFAULT true,
  vinculado_por            uuid NOT NULL REFERENCES persona (id),
  vinculado_en             timestamptz NOT NULL DEFAULT now(),
  desvinculado_por         uuid REFERENCES persona (id),
  desvinculado_en          timestamptz,
  motivo_de_desvinculacion text CONSTRAINT vcvc_motivo_ck CHECK (motivo_de_desvinculacion IS NULL OR texto_de_catalogo_valido(motivo_de_desvinculacion, 500)),
  actualizado_en           timestamptz NOT NULL DEFAULT now(),
  version                  integer NOT NULL DEFAULT 1,
  CONSTRAINT vinculo_de_cobro_de_venta_cargada_pkey PRIMARY KEY (id),
  CONSTRAINT vcvc_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT vcvc_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT vcvc_cobro_fkey FOREIGN KEY (empresa_id, cobro_id) REFERENCES cobro (empresa_id, movimiento_id),
  CONSTRAINT vcvc_rastro_ck CHECK (
    (vigente AND desvinculado_por IS NULL AND desvinculado_en IS NULL AND motivo_de_desvinculacion IS NULL)
    OR (NOT vigente AND desvinculado_por IS NOT NULL AND desvinculado_en IS NOT NULL AND motivo_de_desvinculacion IS NOT NULL)
  )
);
-- Un cobro en a lo sumo UN comprobante vigente (DEC-CVC-008; Q19 sigue abierta con el dueño).
CREATE UNIQUE INDEX vcvc_cobro_vigente_uk ON vinculo_de_cobro_de_venta_cargada (empresa_id, cobro_id) WHERE vigente;
CREATE INDEX vcvc_comprobante_ix ON vinculo_de_cobro_de_venta_cargada (empresa_id, comprobante_id) WHERE vigente;

-- El vínculo nuevo: comprobante REGISTRADO (tomado FOR SHARE: anularlo y vincular a la vez se turnan), cobro de la misma sucursal, sin anular y por no más que su importe.
CREATE FUNCTION ventas_cargadas_vinculo_validar() RETURNS trigger LANGUAGE plpgsql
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

-- Desvincular es lo único que cambia una fila: pasa de vigente a no vigente, con quién (la persona del contexto) y por qué; cuándo lo fija la base. No vuelve a vigente y lo demás es inmutable.
CREATE FUNCTION ventas_cargadas_vinculo_transicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_columnas text[] := ARRAY['version', 'actualizado_en'];
BEGIN
  IF OLD.vigente AND NOT NEW.vigente THEN
    IF NEW.desvinculado_por IS DISTINCT FROM (SELECT public.app_persona_id()) THEN
      RAISE EXCEPTION 'desvincular deja quién: la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_desvinculado_por';
    END IF;
    NEW.desvinculado_en := now();
    v_columnas := v_columnas || ARRAY['vigente', 'desvinculado_por', 'desvinculado_en', 'motivo_de_desvinculacion'];
  ELSIF OLD.vigente = NEW.vigente AND NOT OLD.vigente THEN
    RAISE EXCEPTION 'un vínculo desvinculado no cambia más' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_desvinculado_inmutable';
  ELSIF NOT OLD.vigente AND NEW.vigente THEN
    RAISE EXCEPTION 'un vínculo desvinculado no vuelve a estar vigente: se crea otro' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_desvinculado_inmutable';
  END IF;
  IF (to_jsonb(NEW) - v_columnas) IS DISTINCT FROM (to_jsonb(OLD) - v_columnas) THEN
    RAISE EXCEPTION 'un vínculo solo cambia al desvincularse' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Anular el comprobante libera sus cobros en la misma transacción (los desvincula con la persona que anuló).
CREATE FUNCTION ventas_cargadas_liberar_vinculos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ANULADO' AND OLD.estado <> 'ANULADO' THEN
    UPDATE public.vinculo_de_cobro_de_venta_cargada v
       SET vigente = false, desvinculado_por = NEW.anulado_por, motivo_de_desvinculacion = 'El comprobante se anuló'
     WHERE v.empresa_id = NEW.empresa_id AND v.comprobante_id = NEW.id AND v.vigente;
  END IF;
  RETURN NULL;
END
$$;

-- Un REGISTRADO sin medio ni «a cuenta» deriva su medio de los cobros vinculados: al confirmar tiene que tener al menos uno vigente. Se mira desde el comprobante (al entrar o completarse) y desde el vínculo (al desvincularse).
CREATE FUNCTION ventas_cargadas_cobros_del_comprobante() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_empresa uuid;
  v_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'comprobante_de_venta_cargado' THEN
    v_empresa := NEW.empresa_id;
    v_id := NEW.id;
  ELSE
    v_empresa := NEW.empresa_id;
    v_id := NEW.comprobante_id;
  END IF;
  IF EXISTS (
       SELECT 1 FROM public.comprobante_de_venta_cargado c
        WHERE c.id = v_id AND c.empresa_id = v_empresa AND c.estado = 'REGISTRADO' AND c.medio_de_pago_id IS NULL AND NOT c.a_cuenta
          AND NOT EXISTS (SELECT 1 FROM public.vinculo_de_cobro_de_venta_cargada v WHERE v.empresa_id = c.empresa_id AND v.comprobante_id = c.id AND v.vigente)) THEN
    RAISE EXCEPTION 'un comprobante registrado sin medio ni «a cuenta» necesita al menos un cobro vinculado' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_sin_medio_ni_cobros';
  END IF;
  RETURN NULL;
END
$$;

ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_medio_pendiente_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_medio_pendiente_ck CHECK (estado <> 'PENDIENTE_DE_COMPLETAR' OR (medio_de_pago_id IS NULL AND NOT a_cuenta));

CREATE TRIGGER vcvc_validar BEFORE INSERT ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_vinculo_validar();
CREATE TRIGGER vcvc_transicion BEFORE UPDATE ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_vinculo_transicion();
CREATE TRIGGER vcvc_version BEFORE UPDATE ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER vcvc_sin_borrado BEFORE DELETE ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER vcvc_sin_truncate BEFORE TRUNCATE ON vinculo_de_cobro_de_venta_cargada FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER comprobante_cargado_libera AFTER UPDATE ON comprobante_de_venta_cargado FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_liberar_vinculos();
CREATE CONSTRAINT TRIGGER comprobante_cargado_cobros AFTER INSERT OR UPDATE ON comprobante_de_venta_cargado DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_cobros_del_comprobante();
CREATE CONSTRAINT TRIGGER vcvc_cobros AFTER UPDATE ON vinculo_de_cobro_de_venta_cargada DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_cobros_del_comprobante();

REVOKE ALL ON vinculo_de_cobro_de_venta_cargada FROM PUBLIC;
GRANT SELECT ON vinculo_de_cobro_de_venta_cargada TO pedernal_app;
GRANT INSERT (id, empresa_id, comprobante_id, cobro_id, importe_cubierto, vinculado_por) ON vinculo_de_cobro_de_venta_cargada TO pedernal_app;
GRANT UPDATE (vigente, desvinculado_por, motivo_de_desvinculacion) ON vinculo_de_cobro_de_venta_cargada TO pedernal_app;

ALTER TABLE vinculo_de_cobro_de_venta_cargada ENABLE ROW LEVEL SECURITY;
ALTER TABLE vinculo_de_cobro_de_venta_cargada FORCE ROW LEVEL SECURITY;
CREATE POLICY vinculo_de_cobro_de_venta_cargada_app_leer ON vinculo_de_cobro_de_venta_cargada FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
-- El alta ata el «quién» a la persona del contexto firmado (COM-17): ningún vínculo «a nombre de otro».
CREATE POLICY vinculo_de_cobro_de_venta_cargada_app_alta ON vinculo_de_cobro_de_venta_cargada FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND vinculado_por = (SELECT app_persona_id()));
CREATE POLICY vinculo_de_cobro_de_venta_cargada_app_cambiar ON vinculo_de_cobro_de_venta_cargada FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
