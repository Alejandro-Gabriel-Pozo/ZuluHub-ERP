-- 0440_abonos: el ABONO mensual de un cliente (pieza 6 de Turnos; plan aprobado por el orquestador el 01/01/2027; DEC-RES-193, SUPUESTO).
-- Una tabla nueva y sus disparadores; no toca ninguna tabla existente y no mueve plata: las cuotas llegan en 0441.
--
--  * El plan del abono es un producto del catálogo (su precio e historial ya existen); el cliente es una `parte` de la empresa.
--  * `desde_mes` y `hasta_mes` son el primer día de un mes. `hasta_mes` es el ÚLTIMO que se cobra; vacío = sigue. Un mes antes de `desde_mes` = no cobra ninguno.
--  * Un cliente no tiene dos abonos del mismo plan que cobren el mismo mes, tampoco con dos pedidos a la vez (exclusión).
--  * `id` lo manda la aplicación: es la idempotencia del alta. Nada se edita ni se borra: lo único que cambia, una vez, es la baja, y sube `version`.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. RLS activa y forzada; solo la aplicación; INSERT y UPDATE por columna.
--  * Reversión: `migraciones/reversiones/0440_revertir_abonos.sql`. FRENA (55000) si hay algún abono.

DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regclass('public.producto') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') THEN
    RAISE EXCEPTION '0440 necesita 0001, 0025, 0034 y 0172 (btree_gist) aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.abono') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla abono ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE abono (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  parte_id        uuid NOT NULL,
  producto_id     uuid NOT NULL,
  desde_mes       date NOT NULL,
  hasta_mes       date,
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,           -- el `ahora` de la aplicación
  creado_en       timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  baja_por        uuid,
  baja_en         timestamptz,
  CONSTRAINT abono_pkey PRIMARY KEY (id),
  CONSTRAINT abono_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT abono_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT abono_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT abono_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT abono_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT abono_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT abono_baja_por_fkey FOREIGN KEY (baja_por) REFERENCES persona (id),
  CONSTRAINT abono_meses_ck CHECK (
    desde_mes BETWEEN date '2000-01-01' AND date '2200-12-01' AND EXTRACT(DAY FROM desde_mes) = 1
    AND (hasta_mes IS NULL OR (EXTRACT(DAY FROM hasta_mes) = 1 AND hasta_mes <= date '2200-12-01'
         AND hasta_mes >= (desde_mes - interval '1 month')::date))
  ),
  CONSTRAINT abono_baja_ck CHECK ((hasta_mes IS NULL) = (baja_por IS NULL) AND (hasta_mes IS NULL) = (baja_en IS NULL)),
  CONSTRAINT abono_sin_mes_repetido EXCLUDE USING gist (
    empresa_id WITH =, parte_id WITH =, producto_id WITH =,
    daterange(desde_mes, (hasta_mes + interval '1 month')::date, '[)') WITH &&
  )
);
CREATE INDEX abono_por_sucursal_idx ON abono (empresa_id, sucursal_id, desde_mes);

CREATE FUNCTION abono_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el abono lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'abono_persona_del_contexto';
  END IF;
  IF NEW.hasta_mes IS NOT NULL OR NEW.version <> 1 THEN
    RAISE EXCEPTION 'un abono nace sin baja' USING ERRCODE = '23514', CONSTRAINT = 'abono_nace_vigente';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION abono_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.parte_id IS DISTINCT FROM OLD.parte_id OR NEW.producto_id IS DISTINCT FROM OLD.producto_id OR NEW.desde_mes IS DISTINCT FROM OLD.desde_mes
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un abono no cambia: se da de baja' USING ERRCODE = '23514', CONSTRAINT = 'abono_inmutable';
  END IF;
  IF OLD.hasta_mes IS NOT NULL THEN
    RAISE EXCEPTION 'un abono se da de baja una sola vez' USING ERRCODE = '23514', CONSTRAINT = 'abono_baja_unica';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'la versión del abono sube de a uno' USING ERRCODE = '23514', CONSTRAINT = 'abono_version';
  END IF;
  IF NEW.baja_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la baja la hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'abono_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER abono_alta BEFORE INSERT ON abono FOR EACH ROW EXECUTE FUNCTION abono_validar_alta();
CREATE TRIGGER abono_cambio BEFORE UPDATE ON abono FOR EACH ROW EXECUTE FUNCTION abono_validar_cambio();
CREATE TRIGGER abono_sin_borrado BEFORE DELETE ON abono FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER abono_sin_truncate BEFORE TRUNCATE ON abono FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON abono FROM PUBLIC;
GRANT SELECT ON abono TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, parte_id, producto_id, desde_mes, creado_por, dado_de_alta_en) ON abono TO pedernal_app;
GRANT UPDATE (hasta_mes, baja_por, baja_en, version) ON abono TO pedernal_app;

ALTER TABLE abono ENABLE ROW LEVEL SECURITY;
ALTER TABLE abono FORCE ROW LEVEL SECURITY;
CREATE POLICY abono_app_leer ON abono FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY abono_app_alta ON abono FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY abono_app_cambiar ON abono FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
