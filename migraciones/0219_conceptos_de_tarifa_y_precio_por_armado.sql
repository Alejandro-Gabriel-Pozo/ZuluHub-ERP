-- 0219_conceptos_de_tarifa_y_precio_por_armado: cada tarifa dice QUÉ CONCEPTOS cobra y CÓMO se cobra cada uno (plan v2 de tarifas, PR 1; DEC-RES-067). EXIGE un rol que evada RLS (lo cumple el dueño de la base que usa `migrar.yml`); si no, frena sin aplicar nada.
--
-- NO es puramente aditiva: agrega una tabla y dos columnas NULAS, y REEMPLAZA restricciones y dos funciones de 0191 y 0213 por versiones que admiten más. Toda fila que hoy es válida lo sigue
-- siendo y ninguna columna ni dato se borra. RELLENO: cada tarifa anterior recibe como conceptos BASE los productos que hoy tienen precio vigente (así cotiza igual que antes, DEC-RES-067).
-- La carga queda a nombre de quien creó la tarifa (la migración no tiene persona); se reconoce porque `creado_en` es la hora de la migración. Una tarifa sin ningún precio vigente queda sin
-- conceptos y por lo tanto SIN TARIFA hasta que se le carguen.
--
-- Reglas (las de 0191): reversión en `migraciones/reversiones/0219_revertir_conceptos_de_tarifa_y_precio_por_armado.sql`, que FRENA (55000) si hay algo cargado con lo nuevo. Sin SECURITY DEFINER; `search_path`
-- fijo; nadie borra ni trunca; privilegios por columna; RLS activa y forzada; FK compuestas por empresa.
--
--  C1. Un concepto es un producto VENDIBLE dentro de una tarifa, con: `rol` BASE (obligatorio: sin su precio la noche no tiene tarifa) o ADICIONAL; `cobro` POR_ARMADO (un precio por tipo de
--      habitación y armado), POR_CANTIDAD_DE_ADULTOS (un total según cuántos adultos son), POR_PERSONA_ADULTA (un precio que se multiplica por los adultos) o POR_MENOR (se multiplica por los
--      menores); `incluido` (la noche lo trae: figura y no suma; solo un ADICIONAL).
--  C2. Un producto figura a lo sumo una vez del lado de la habitación y una del lado de los menores en cada tarifa (el desayuno de adultos y el de menores pueden ser el mismo producto).
--  C3. Toda tarifa que se da de alta, o a la que se le cambian conceptos, queda al confirmar con al menos un BASE vigente que no sea por menor.
--  C4. No se edita: se quita (una vez) y se agrega otro. Un precio o una regla con importe exige un concepto vigente, no incluido, que se cobre de esa forma; retirar (sin importe) siempre se puede.

DO $$
BEGIN
  IF to_regclass('public.tarifa') IS NULL OR to_regclass('public.valor_de_tarifa') IS NULL OR to_regclass('public.regla_de_tarifa') IS NULL
     OR to_regclass('public.armado') IS NULL OR to_regclass('public.renglon_pactado') IS NULL
     OR to_regprocedure('public.valor_validar_alta()') IS NULL OR to_regprocedure('public.regla_validar_alta()') IS NULL THEN
    RAISE EXCEPTION 'los conceptos de tarifa requieren 0175, 0191 y 0213 aplicadas antes (armados, tarifas y renglones pactados)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.concepto_de_tarifa') IS NOT NULL THEN
    RAISE EXCEPTION 'concepto_de_tarifa nace en 0219 y ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- Los conceptos de una tarifa (C1, C2)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE concepto_de_tarifa (
  id               uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  tarifa_id        uuid NOT NULL,
  producto_id      uuid NOT NULL,
  rol              text NOT NULL,
  cobro            text NOT NULL,
  incluido         boolean NOT NULL,                 -- sin DEFAULT a propósito
  vigente          boolean NOT NULL DEFAULT true,
  cargado_en       timestamptz NOT NULL,
  cargado_por      uuid NOT NULL,
  dado_de_baja_en  timestamptz,
  dado_de_baja_por uuid,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT concepto_de_tarifa_pkey PRIMARY KEY (id),
  CONSTRAINT concepto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT concepto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT concepto_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT concepto_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT concepto_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT concepto_dado_de_baja_por_fkey FOREIGN KEY (dado_de_baja_por) REFERENCES persona (id),
  CONSTRAINT concepto_rol_ck CHECK (rol IN ('BASE', 'ADICIONAL')),
  CONSTRAINT concepto_cobro_ck CHECK (cobro IN ('POR_ARMADO', 'POR_CANTIDAD_DE_ADULTOS', 'POR_PERSONA_ADULTA', 'POR_MENOR')),
  CONSTRAINT concepto_incluido_ck CHECK (NOT incluido OR rol = 'ADICIONAL'),
  CONSTRAINT concepto_baja_ck CHECK (vigente = (dado_de_baja_en IS NULL AND dado_de_baja_por IS NULL))
);
CREATE UNIQUE INDEX concepto_vigente_uk ON concepto_de_tarifa (empresa_id, tarifa_id, producto_id, (cobro = 'POR_MENOR')) WHERE (vigente);

-- ---------------------------------------------------------------------------------------------
-- Relleno de las tarifas que ya existen. Va ANTES de los disparadores y de la RLS de la tabla (no hay persona de contexto). Un rol que no evada RLS leería cero filas y el relleno quedaría
-- vacío sin avisar: se frena. Idempotente: no repite un concepto que ya esté.
-- ---------------------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'el relleno de conceptos necesita que el rol que migra evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
END
$$;

INSERT INTO concepto_de_tarifa (empresa_id, sucursal_id, tarifa_id, producto_id, rol, cobro, incluido, cargado_en, cargado_por)
SELECT DISTINCT t.empresa_id, t.sucursal_id, t.id, v.producto_id, 'BASE',
       CASE v.clave_de_ocupacion WHEN 'MENOR' THEN 'POR_MENOR' ELSE 'POR_CANTIDAD_DE_ADULTOS' END, false, now(), t.creada_por
  FROM (
    SELECT DISTINCT ON (empresa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos)
           empresa_id, tarifa_id, periodo_id, producto_id, clave_de_ocupacion, importe
      FROM valor_de_tarifa
     ORDER BY empresa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, vigente_desde DESC
  ) v
  JOIN periodo_de_tarifa p ON p.id = v.periodo_id AND p.empresa_id = v.empresa_id AND p.vigente
  JOIN tarifa t ON t.id = v.tarifa_id AND t.empresa_id = v.empresa_id
 WHERE v.importe IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM concepto_de_tarifa c
      WHERE c.empresa_id = t.empresa_id AND c.tarifa_id = t.id AND c.producto_id = v.producto_id
        AND (c.cobro = 'POR_MENOR') = (v.clave_de_ocupacion = 'MENOR')
   );

CREATE FUNCTION concepto_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el concepto lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'concepto_persona_del_contexto';
  END IF;
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'un concepto nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'concepto_nace_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una tarifa es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'concepto_producto_vendible';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION concepto_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (to_jsonb(NEW) - 'vigente' - 'dado_de_baja_en' - 'dado_de_baja_por')
     IS DISTINCT FROM (to_jsonb(OLD) - 'vigente' - 'dado_de_baja_en' - 'dado_de_baja_por') THEN
    RAISE EXCEPTION 'un concepto no se edita: se quita y se agrega otro' USING ERRCODE = '23514', CONSTRAINT = 'concepto_inmutable';
  END IF;
  IF NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'un concepto se quita una sola vez' USING ERRCODE = '23514', CONSTRAINT = 'concepto_baja_una_vez';
  END IF;
  IF NEW.dado_de_baja_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el concepto lo quita la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'concepto_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- C3 (diferido al COMMIT). La tarifa se toma FOR UPDATE antes de mirar: dos bajas a la vez de los dos últimos BASE se ordenan y la segunda ve la primera.
CREATE FUNCTION tarifa_verificar_base() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_tarifa uuid;
BEGIN
  IF TG_TABLE_NAME = 'tarifa' THEN
    v_tarifa := NEW.id;
  ELSE
    v_tarifa := NEW.tarifa_id;
  END IF;
  PERFORM 1 FROM public.tarifa t WHERE t.id = v_tarifa AND t.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.concepto_de_tarifa c
     WHERE c.tarifa_id = v_tarifa AND c.empresa_id = NEW.empresa_id AND c.vigente AND c.rol = 'BASE' AND c.cobro <> 'POR_MENOR'
  ) THEN
    RAISE EXCEPTION 'una tarifa necesita al menos un concepto base' USING ERRCODE = '23514', CONSTRAINT = 'tarifa_sin_concepto_base';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER concepto_alta BEFORE INSERT ON concepto_de_tarifa FOR EACH ROW EXECUTE FUNCTION concepto_validar_alta();
CREATE TRIGGER concepto_cambio BEFORE UPDATE ON concepto_de_tarifa FOR EACH ROW EXECUTE FUNCTION concepto_validar_cambio();
CREATE TRIGGER concepto_sin_borrado BEFORE DELETE ON concepto_de_tarifa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER concepto_sin_truncate BEFORE TRUNCATE ON concepto_de_tarifa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER concepto_deja_base AFTER INSERT OR UPDATE ON concepto_de_tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_verificar_base();
CREATE CONSTRAINT TRIGGER tarifa_nace_con_base AFTER INSERT ON tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_verificar_base();

REVOKE ALL ON concepto_de_tarifa FROM PUBLIC;
GRANT SELECT ON concepto_de_tarifa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, tarifa_id, producto_id, rol, cobro, incluido, cargado_en, cargado_por) ON concepto_de_tarifa TO pedernal_app;
GRANT UPDATE (vigente, dado_de_baja_en, dado_de_baja_por) ON concepto_de_tarifa TO pedernal_app;

ALTER TABLE concepto_de_tarifa ENABLE ROW LEVEL SECURITY;
ALTER TABLE concepto_de_tarifa FORCE ROW LEVEL SECURITY;
CREATE POLICY concepto_app_leer ON concepto_de_tarifa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY concepto_app_alta ON concepto_de_tarifa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY concepto_app_cambiar ON concepto_de_tarifa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- ---------------------------------------------------------------------------------------------
-- Precios: el armado y «por persona adulta». La lista de claves se amplía y la «una fila por combinación y momento» suma el armado.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE valor_de_tarifa ADD COLUMN armado_id uuid;
ALTER TABLE valor_de_tarifa ADD CONSTRAINT valor_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id);
ALTER TABLE valor_de_tarifa DROP CONSTRAINT valor_clave_ck;
ALTER TABLE valor_de_tarifa ADD CONSTRAINT valor_clave_ck CHECK (COALESCE(
  (clave_de_ocupacion = 'ADULTOS' AND adultos BETWEEN 1 AND 99 AND armado_id IS NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL AND armado_id IS NOT NULL), false
));
ALTER TABLE valor_de_tarifa DROP CONSTRAINT valor_vigencia_uk;
ALTER TABLE valor_de_tarifa ADD CONSTRAINT valor_vigencia_uk
  UNIQUE NULLS NOT DISTINCT (empresa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, armado_id, vigente_desde);
GRANT INSERT (armado_id) ON valor_de_tarifa TO pedernal_app;

ALTER TABLE regla_de_tarifa ADD COLUMN armado_id uuid;                 -- NULL = cualquier armado
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id);
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_ocupacion_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_ocupacion_ck CHECK (COALESCE(
  (clave_de_ocupacion IS NULL AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ADULTOS' AND (adultos IS NULL OR adultos BETWEEN 1 AND 99) AND armado_id IS NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_tipo_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_tipo_ck CHECK (COALESCE(
  (tipo_de_regla IS NULL AND valor IS NULL)
  OR (tipo_de_regla = 'PORCENTAJE' AND valor BETWEEN -100 AND 1000)
  OR (tipo_de_regla = 'SUMA_FIJA' AND valor > -1000000000 AND valor < 1000000000 AND valor <> 0)
  OR (tipo_de_regla = 'REEMPLAZO' AND valor >= 0 AND valor < 1000000000
      AND categoria_id IS NOT NULL AND clave_de_ocupacion IS NOT NULL
      AND (clave_de_ocupacion <> 'ADULTOS' OR adultos IS NOT NULL) AND (clave_de_ocupacion <> 'ARMADO' OR armado_id IS NOT NULL)), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_vigencia_uk;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_vigencia_uk UNIQUE NULLS NOT DISTINCT (
  empresa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, armado_id, vigente_desde
);
GRANT INSERT (armado_id) ON regla_de_tarifa TO pedernal_app;

-- C4: lo de 0191 más la exigencia del concepto. El concepto se toma FOR SHARE: quien lo quita a la vez espera.
CREATE OR REPLACE FUNCTION valor_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el valor lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan valores en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una tarifa es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_producto_vendible';
  END IF;
  IF NEW.importe IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.concepto_de_tarifa c
     WHERE c.tarifa_id = NEW.tarifa_id AND c.empresa_id = NEW.empresa_id AND c.producto_id = NEW.producto_id AND c.vigente AND NOT c.incluido
       AND c.cobro = CASE NEW.clave_de_ocupacion WHEN 'ARMADO' THEN 'POR_ARMADO' WHEN 'ADULTOS' THEN 'POR_CANTIDAD_DE_ADULTOS'
                                                 WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR' END
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'la tarifa no cobra ese concepto de esa forma' USING ERRCODE = '23514', CONSTRAINT = 'valor_concepto_de_la_tarifa';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION regla_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la regla la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan reglas en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una regla es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_producto_vendible';
  END IF;
  IF NEW.tipo_de_regla IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.concepto_de_tarifa c
     WHERE c.tarifa_id = NEW.tarifa_id AND c.empresa_id = NEW.empresa_id AND c.producto_id = NEW.producto_id AND c.vigente AND NOT c.incluido
       AND (NEW.clave_de_ocupacion IS NULL
            OR c.cobro = CASE NEW.clave_de_ocupacion WHEN 'ARMADO' THEN 'POR_ARMADO' WHEN 'ADULTOS' THEN 'POR_CANTIDAD_DE_ADULTOS'
                                                     WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR' END)
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'la tarifa no cobra ese concepto de esa forma' USING ERRCODE = '23514', CONSTRAINT = 'regla_concepto_de_la_tarifa';
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- Precio pactado (0213): las claves nuevas y lo «incluido» (importe 0, sin valor: lo trae la tarifa y queda en la foto). Lo incluido del menor lleva su propia clave: el mismo producto
-- puede venir incluido para los adultos y para los menores en la misma noche (`renglon_vigente_uk`).
-- ---------------------------------------------------------------------------------------------
ALTER TABLE renglon_pactado DROP CONSTRAINT renglon_clave_ck;
ALTER TABLE renglon_pactado ADD CONSTRAINT renglon_clave_ck
  CHECK (clave_de_ocupacion IS NULL OR clave_de_ocupacion IN ('ADULTOS', 'ADULTO', 'ARMADO', 'MENOR', 'INCLUIDO', 'MENOR_INCLUIDO'));
ALTER TABLE renglon_pactado DROP CONSTRAINT renglon_origen_ck;
ALTER TABLE renglon_pactado ADD CONSTRAINT renglon_origen_ck CHECK (COALESCE(
  (origen = 'TARIFA' AND tarifa_id IS NOT NULL AND origen_del_precio IN ('BASE', 'DIA_DE_SEMANA', 'FERIADO')
    AND ((valor_id IS NOT NULL AND COALESCE(clave_de_ocupacion, '') NOT IN ('INCLUIDO', 'MENOR_INCLUIDO'))
         OR (valor_id IS NULL AND clave_de_ocupacion IN ('INCLUIDO', 'MENOR_INCLUIDO') AND importe = 0)))
  OR (origen IN ('MANUAL', 'PACTADO') AND tarifa_id IS NULL AND valor_id IS NULL AND origen_del_precio IS NULL), false
));
