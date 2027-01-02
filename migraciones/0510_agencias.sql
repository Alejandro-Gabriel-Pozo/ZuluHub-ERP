-- 0510_agencias: la AGENCIA de viajes (DEC-RES-221). Es una `parte` del directorio con su porcentaje de comisión. No toca tablas existentes.
--  * `id` lo manda la aplicación (idempotencia del alta). Una parte es agencia una sola vez por empresa.
--  * Cambia solo `porcentaje` y `activa`, sumando `version` de a uno. No se borra.
--  * Reversión: `migraciones/reversiones/0510_revertir_agencias.sql`. FRENA (55000) si hay alguna agencia.
DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL THEN
    RAISE EXCEPTION '0510 necesita 0001, 0025 y 0034 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.agencia') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla agencia ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE agencia (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL,
  parte_id       uuid NOT NULL,
  porcentaje     numeric(5,2) NOT NULL,
  activa         boolean NOT NULL DEFAULT true,
  creada_por     uuid NOT NULL,
  dada_de_alta_en timestamptz NOT NULL,              -- el `ahora` de la aplicación
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT agencia_pkey PRIMARY KEY (id),
  CONSTRAINT agencia_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT agencia_parte_uk UNIQUE (empresa_id, parte_id),
  CONSTRAINT agencia_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT agencia_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT agencia_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT agencia_porcentaje_ck CHECK (porcentaje BETWEEN 0 AND 100)
);

CREATE FUNCTION agencia_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la agencia la carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'agencia_persona_del_contexto';
    END IF;
    IF NEW.version <> 1 OR NOT NEW.activa THEN
      RAISE EXCEPTION 'una agencia nace activa' USING ERRCODE = '23514', CONSTRAINT = 'agencia_nace_activa';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.parte_id IS DISTINCT FROM OLD.parte_id
       OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dada_de_alta_en IS DISTINCT FROM OLD.dada_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'de una agencia solo cambian la comisión y si está activa' USING ERRCODE = '23514', CONSTRAINT = 'agencia_inmutable';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
      RAISE EXCEPTION 'la versión de la agencia sube de a uno' USING ERRCODE = '23514', CONSTRAINT = 'agencia_version';
    END IF;
    NEW.actualizado_en := now();
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER agencia_validar BEFORE INSERT OR UPDATE ON agencia FOR EACH ROW EXECUTE FUNCTION agencia_validar();
CREATE TRIGGER agencia_sin_borrado BEFORE DELETE ON agencia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER agencia_sin_truncate BEFORE TRUNCATE ON agencia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON agencia FROM PUBLIC;
GRANT SELECT ON agencia TO pedernal_app;
GRANT INSERT (id, empresa_id, parte_id, porcentaje, creada_por, dada_de_alta_en) ON agencia TO pedernal_app;
GRANT UPDATE (porcentaje, activa, version) ON agencia TO pedernal_app;

ALTER TABLE agencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE agencia FORCE ROW LEVEL SECURITY;
CREATE POLICY agencia_app_leer ON agencia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY agencia_app_alta ON agencia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY agencia_app_cambiar ON agencia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
