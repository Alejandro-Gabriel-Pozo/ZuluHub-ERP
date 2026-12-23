-- 0231_tipos_de_habitacion_de_empresa: la lista de TIPOS DE HABITACIÓN de la EMPRESA (solo el nombre) y a cuál de ellos corresponde cada tipo de una sucursal (plan B' de Tarifas, tramo B1;
-- dueño: «B con catálogo de empresa parece lo más razonable y efectivo que C en si misma»). Es el paso previo a la tarifa compartida (B2): sus precios se aplican por esta asignación y no por el nombre.
-- Es ADITIVA: una tabla nueva, una columna NULA en `categoria_de_recurso` y dos disparadores; ningún dato existente cambia y ninguna clave de 0168 ni de 0191 se toca.
--
--  * Su reversión es un script aparte: `migraciones/reversiones/0231_revertir_tipos_de_habitacion_de_empresa.sql`. FRENA si hay algún tipo de empresa o alguna asignación.
--  * Ninguna función SECURITY DEFINER; toda función fija `search_path` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; un tipo de empresa se da de baja (`activo`), no se borra. RLS activa y FORZADA; una política por comando.
--  * La capacidad y el encuadre siguen en el tipo de la sucursal: acá solo hay un nombre.
--  * T1. El nombre es único entre los ACTIVOS de la empresa, sin distinguir mayúsculas (`sucursal_nombre_ci`, como 0168). Uno dado de baja libera su nombre.
--  * T2. En una sucursal, un solo tipo por cada tipo de empresa (`categoria_tipo_de_empresa_uk`). Un tipo de sucursal dado de baja sigue ocupando su lugar.
--  * T3. No se asigna un tipo de empresa dado de baja, ni se da de baja uno que algún tipo de sucursal usa. Las dos cosas a la vez se serializan por el bloqueo de la fila del tipo de empresa.

DO $$
BEGIN
  IF to_regclass('public.categoria_de_recurso') IS NULL OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'los tipos de habitación de la empresa requieren 0168 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tipo_de_habitacion_de_empresa') IS NOT NULL THEN
    RAISE EXCEPTION 'los tipos de habitación de la empresa nacen en 0231: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE tipo_de_habitacion_de_empresa (
  id              uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  nombre          text NOT NULL,
  activo          boolean NOT NULL DEFAULT true,
  dado_de_alta_en timestamptz NOT NULL,             -- el `ahora` de la aplicación, no now()
  creado_por      uuid NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT tipo_de_habitacion_de_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT tipo_empresa_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT tipo_empresa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT tipo_empresa_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT tipo_empresa_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80))
);
CREATE UNIQUE INDEX tipo_empresa_nombre_uk ON tipo_de_habitacion_de_empresa (empresa_id, nombre COLLATE sucursal_nombre_ci) WHERE activo;

ALTER TABLE categoria_de_recurso ADD COLUMN tipo_de_empresa_id uuid;
ALTER TABLE categoria_de_recurso ADD CONSTRAINT categoria_tipo_de_empresa_fkey
  FOREIGN KEY (tipo_de_empresa_id, empresa_id) REFERENCES tipo_de_habitacion_de_empresa (id, empresa_id);
CREATE UNIQUE INDEX categoria_tipo_de_empresa_uk ON categoria_de_recurso (empresa_id, sucursal_id, tipo_de_empresa_id) WHERE tipo_de_empresa_id IS NOT NULL;

CREATE FUNCTION tipo_empresa_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el tipo de la empresa lo da de alta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'tipo_empresa_persona_del_contexto';
  END IF;
  IF NOT NEW.activo THEN
    RAISE EXCEPTION 'un tipo de la empresa nace activo'
      USING ERRCODE = '23514', CONSTRAINT = 'tipo_empresa_nace_activo';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION tipo_empresa_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un tipo de la empresa no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'tipo_empresa_inmutable';
  END IF;
  -- La fila ya está tomada por este UPDATE: una asignación simultánea (que la toma FOR SHARE) espera, y al revés.
  IF OLD.activo AND NOT NEW.activo AND EXISTS (
    SELECT 1 FROM public.categoria_de_recurso c WHERE c.empresa_id = NEW.empresa_id AND c.tipo_de_empresa_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'hay tipos de sucursal que usan este tipo de la empresa'
      USING ERRCODE = '23514', CONSTRAINT = 'tipo_empresa_sin_uso';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION categoria_validar_tipo_de_empresa() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.tipo_de_empresa_id IS NOT NULL AND NEW.tipo_de_empresa_id IS DISTINCT FROM OLD.tipo_de_empresa_id THEN
    PERFORM 1 FROM public.tipo_de_habitacion_de_empresa t
     WHERE t.id = NEW.tipo_de_empresa_id AND t.empresa_id = NEW.empresa_id AND t.activo
       FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'no se asigna un tipo de la empresa dado de baja o ajeno'
        USING ERRCODE = '23514', CONSTRAINT = 'categoria_tipo_de_empresa_activo';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tipo_empresa_alta BEFORE INSERT ON tipo_de_habitacion_de_empresa FOR EACH ROW EXECUTE FUNCTION tipo_empresa_validar_alta();
CREATE TRIGGER tipo_empresa_cambio BEFORE UPDATE ON tipo_de_habitacion_de_empresa FOR EACH ROW EXECUTE FUNCTION tipo_empresa_validar_cambio();
CREATE TRIGGER tipo_empresa_version BEFORE UPDATE ON tipo_de_habitacion_de_empresa FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER tipo_empresa_sin_borrado BEFORE DELETE ON tipo_de_habitacion_de_empresa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tipo_empresa_sin_truncate BEFORE TRUNCATE ON tipo_de_habitacion_de_empresa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER categoria_tipo_de_empresa BEFORE UPDATE OF tipo_de_empresa_id ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION categoria_validar_tipo_de_empresa();

REVOKE ALL ON tipo_de_habitacion_de_empresa FROM PUBLIC;
GRANT SELECT ON tipo_de_habitacion_de_empresa TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, dado_de_alta_en, creado_por) ON tipo_de_habitacion_de_empresa TO pedernal_app;
GRANT UPDATE (nombre, activo) ON tipo_de_habitacion_de_empresa TO pedernal_app;
GRANT UPDATE (tipo_de_empresa_id) ON categoria_de_recurso TO pedernal_app;

ALTER TABLE tipo_de_habitacion_de_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipo_de_habitacion_de_empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY tipo_empresa_app_leer ON tipo_de_habitacion_de_empresa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY tipo_empresa_app_alta ON tipo_de_habitacion_de_empresa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY tipo_empresa_app_cambiar ON tipo_de_habitacion_de_empresa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
