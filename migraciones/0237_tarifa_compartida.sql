-- 0237_tarifa_compartida: una misma tarifa en varias sucursales (plan B' de Tarifas, tramo B2). Cada sucursal CONSERVA su tarifa y sus ids; `tarifa.compartida_id` dice que van juntas.
-- Mientras una tarifa está vinculada NO se edita (ni ella ni sus partes): la propagación de cambios llega en B3 y, hasta entonces, editar una sola haría divergir las sucursales.
-- Es ADITIVA: una tabla nueva, una columna NULA en `tarifa` y disparadores; ningún dato existente cambia.
--
--  * Su reversión es un script aparte: `migraciones/reversiones/0237_revertir_tarifa_compartida.sql`. FRENA si hay alguna tarifa compartida.
--  * Ninguna función SECURITY DEFINER; toda función fija `search_path` y califica sus tablas con `public.`. Nadie recibe DELETE ni TRUNCATE. RLS activa y FORZADA.
--  * V1. Una sola tarifa por sucursal en cada compartida (`tarifa_compartida_sucursal_uk`).
--  * V2. Vinculada: no cambian el nombre, el redondeo ni el estado, y no entra ni cambia ningún período, concepto, valor ni regla. La parte toma la tarifa FOR SHARE: vincular y editar se serializan.
--  * V3. Un tipo de habitación con precios o reglas en una tarifa compartida no cambia ni pierde su tipo de la empresa.

DO $$
BEGIN
  IF to_regclass('public.tarifa') IS NULL OR to_regclass('public.concepto_de_tarifa') IS NULL OR to_regclass('public.tipo_de_habitacion_de_empresa') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL THEN
    RAISE EXCEPTION 'las tarifas compartidas requieren 0191, 0219 y 0234 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tarifa_compartida') IS NOT NULL THEN
    RAISE EXCEPTION 'las tarifas compartidas nacen en 0237: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE tarifa_compartida (
  id          uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app
  empresa_id  uuid NOT NULL,
  creada_en   timestamptz NOT NULL,             -- el `ahora` de la aplicación, no now()
  creada_por  uuid NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tarifa_compartida_pkey PRIMARY KEY (id),
  CONSTRAINT tarifa_compartida_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT tarifa_compartida_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT tarifa_compartida_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id)
);

ALTER TABLE tarifa ADD COLUMN compartida_id uuid;
ALTER TABLE tarifa ADD CONSTRAINT tarifa_compartida_fkey FOREIGN KEY (compartida_id, empresa_id) REFERENCES tarifa_compartida (id, empresa_id);
CREATE UNIQUE INDEX tarifa_compartida_sucursal_uk ON tarifa (empresa_id, compartida_id, sucursal_id) WHERE compartida_id IS NOT NULL;

CREATE FUNCTION tarifa_compartida_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la tarifa compartida la crea la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_compartida_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION tarifa_vinculada_sin_edicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.compartida_id IS NOT NULL AND (NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.redondeo IS DISTINCT FROM OLD.redondeo OR NEW.estado IS DISTINCT FROM OLD.estado) THEN
    RAISE EXCEPTION 'una tarifa vinculada no se edita'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_sin_edicion';
  END IF;
  IF OLD.compartida_id IS NOT NULL AND NEW.compartida_id IS NOT NULL AND NEW.compartida_id IS DISTINCT FROM OLD.compartida_id THEN
    RAISE EXCEPTION 'una tarifa vinculada no pasa de una compartida a otra'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_no_se_muda';
  END IF;
  RETURN NEW;
END
$$;

-- Períodos, conceptos, valores y reglas: la tarifa se toma FOR SHARE (quien la vincula la tiene FOR UPDATE) y se mira lo último confirmado.
CREATE FUNCTION tarifa_vinculada_sin_partes_nuevas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compartida uuid;
BEGIN
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.id = NEW.tarifa_id AND t.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_compartida IS NOT NULL THEN
    RAISE EXCEPTION 'una tarifa vinculada no se edita'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_sin_edicion';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION categoria_precios_compartidos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.tipo_de_empresa_id IS NOT NULL AND NEW.tipo_de_empresa_id IS DISTINCT FROM OLD.tipo_de_empresa_id AND EXISTS (
    SELECT 1 FROM public.tarifa t
     WHERE t.empresa_id = NEW.empresa_id AND t.sucursal_id = NEW.sucursal_id AND t.compartida_id IS NOT NULL
       AND (EXISTS (SELECT 1 FROM public.valor_de_tarifa v WHERE v.empresa_id = t.empresa_id AND v.tarifa_id = t.id AND v.categoria_id = NEW.id)
         OR EXISTS (SELECT 1 FROM public.regla_de_tarifa r WHERE r.empresa_id = t.empresa_id AND r.tarifa_id = t.id AND r.categoria_id = NEW.id))
  ) THEN
    RAISE EXCEPTION 'este tipo tiene precios en una tarifa compartida'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_precios_compartidos';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tarifa_compartida_alta BEFORE INSERT ON tarifa_compartida FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_validar_alta();
CREATE TRIGGER tarifa_compartida_sin_borrado BEFORE DELETE ON tarifa_compartida FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tarifa_compartida_sin_truncate BEFORE TRUNCATE ON tarifa_compartida FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tarifa_vinculada BEFORE UPDATE ON tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_vinculada_sin_edicion();
CREATE TRIGGER periodo_vinculado BEFORE INSERT OR UPDATE ON periodo_de_tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_vinculada_sin_partes_nuevas();
CREATE TRIGGER concepto_vinculado BEFORE INSERT OR UPDATE ON concepto_de_tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_vinculada_sin_partes_nuevas();
CREATE TRIGGER valor_vinculado BEFORE INSERT ON valor_de_tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_vinculada_sin_partes_nuevas();
CREATE TRIGGER regla_vinculada BEFORE INSERT ON regla_de_tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_vinculada_sin_partes_nuevas();
CREATE TRIGGER categoria_precios_compartidos BEFORE UPDATE OF tipo_de_empresa_id ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION categoria_precios_compartidos();

REVOKE ALL ON tarifa_compartida FROM PUBLIC;
GRANT SELECT ON tarifa_compartida TO pedernal_app;
GRANT INSERT (id, empresa_id, creada_en, creada_por) ON tarifa_compartida TO pedernal_app;
GRANT UPDATE (compartida_id) ON tarifa TO pedernal_app;

ALTER TABLE tarifa_compartida ENABLE ROW LEVEL SECURITY;
ALTER TABLE tarifa_compartida FORCE ROW LEVEL SECURITY;
CREATE POLICY tarifa_compartida_app_leer ON tarifa_compartida FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY tarifa_compartida_app_alta ON tarifa_compartida FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
