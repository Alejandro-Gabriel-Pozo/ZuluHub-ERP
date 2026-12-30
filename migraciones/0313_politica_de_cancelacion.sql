-- 0313_politica_de_cancelacion: la política de cancelación de cada SUCURSAL (DEC-RES-130; acta A-104 punto 2): tramos de horas antes de la entrada con el porcentaje de la seña que se devuelve y adónde va lo que no.
-- ADITIVA: dos tablas nuevas y sus disparadores. Sin fila, rige la de fábrica que está en el código.
--
--  * Versiones de solo alta: cambiar la política es cargar otra. Rige la vigente cuando se creó la estadía (A-105), así que una versión no se edita, no se borra ni recibe tramos después.
--  * `creada_en` lo pone la base (no se antedata). Los tramos entran en la misma transacción que su versión.
--  * `destino_de_lo_no_devuelto`: lo que el tramo no devuelve se propone retener o dejar a favor del cliente (DEC-RES-150). Sin valor de fábrica en la base: quien carga lo dice.
--  * `texto` es el que escribe el hotel para mostrar; no lo interpreta nadie.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE. Claves foráneas compuestas con la empresa.
--  * Reversión: `migraciones/reversiones/0313_revertir_politica_de_cancelacion.sql`. FRENA (55000) si hay políticas cargadas.

DO $$
BEGIN
  IF to_regclass('public.resolucion_de_sena') IS NULL OR to_regclass('public.sucursal') IS NULL THEN
    RAISE EXCEPTION '0313 requiere 0312 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.politica_de_cancelacion') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0313 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE politica_de_cancelacion (
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  texto       text,
  creada_por  uuid NOT NULL,
  creada_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT politica_de_cancelacion_pkey PRIMARY KEY (id),
  CONSTRAINT politica_de_cancelacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT politica_de_cancelacion_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT politica_de_cancelacion_momento_uk UNIQUE (empresa_id, sucursal_id, creada_en),
  CONSTRAINT politica_de_cancelacion_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT politica_de_cancelacion_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT politica_de_cancelacion_texto_ck CHECK (texto IS NULL OR (texto = btrim(texto) AND char_length(texto) BETWEEN 1 AND 2000))
);

CREATE TABLE tramo_de_cancelacion (
  empresa_id              uuid NOT NULL,
  politica_id             uuid NOT NULL,
  horas_antes             integer NOT NULL,
  porcentaje_que_devuelve integer NOT NULL,
  destino_de_lo_no_devuelto text  NOT NULL,
  CONSTRAINT tramo_de_cancelacion_pkey PRIMARY KEY (empresa_id, politica_id, horas_antes),
  CONSTRAINT tramo_de_cancelacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT tramo_de_cancelacion_politica_fkey FOREIGN KEY (politica_id, empresa_id) REFERENCES politica_de_cancelacion (id, empresa_id),
  CONSTRAINT tramo_de_cancelacion_horas_ck CHECK (horas_antes BETWEEN 0 AND 8760),
  CONSTRAINT tramo_de_cancelacion_porcentaje_ck CHECK (porcentaje_que_devuelve BETWEEN 0 AND 100),
  CONSTRAINT tramo_de_cancelacion_destino_ck CHECK (destino_de_lo_no_devuelto IN ('RETENCION', 'A_FAVOR'))
);

CREATE FUNCTION politica_de_cancelacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la política la carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'politica_de_cancelacion_persona_del_contexto';
  END IF;
  IF NEW.creada_en IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'una política no se antedata' USING ERRCODE = '23514', CONSTRAINT = 'politica_de_cancelacion_momento';
  END IF;
  RETURN NEW;
END
$$;

-- Los tramos entran con su versión: agregarle uno después cambiaría lo que rigió para las reservas ya hechas.
CREATE FUNCTION tramo_de_cancelacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.politica_de_cancelacion p WHERE p.id = NEW.politica_id AND p.empresa_id = NEW.empresa_id AND p.creada_en = now()) THEN
    RAISE EXCEPTION 'una política cargada no recibe tramos' USING ERRCODE = '23514', CONSTRAINT = 'tramo_de_cancelacion_politica_cerrada';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER politica_de_cancelacion_alta BEFORE INSERT ON politica_de_cancelacion FOR EACH ROW EXECUTE FUNCTION politica_de_cancelacion_validar_alta();
CREATE TRIGGER tramo_de_cancelacion_alta BEFORE INSERT ON tramo_de_cancelacion FOR EACH ROW EXECUTE FUNCTION tramo_de_cancelacion_validar_alta();
CREATE TRIGGER politica_de_cancelacion_solo_insercion BEFORE UPDATE ON politica_de_cancelacion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER politica_de_cancelacion_sin_borrado BEFORE DELETE ON politica_de_cancelacion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER politica_de_cancelacion_sin_truncate BEFORE TRUNCATE ON politica_de_cancelacion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tramo_de_cancelacion_solo_insercion BEFORE UPDATE ON tramo_de_cancelacion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER tramo_de_cancelacion_sin_borrado BEFORE DELETE ON tramo_de_cancelacion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tramo_de_cancelacion_sin_truncate BEFORE TRUNCATE ON tramo_de_cancelacion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON politica_de_cancelacion, tramo_de_cancelacion FROM PUBLIC;
REVOKE ALL ON FUNCTION politica_de_cancelacion_validar_alta(), tramo_de_cancelacion_validar_alta() FROM PUBLIC;
GRANT SELECT ON politica_de_cancelacion, tramo_de_cancelacion TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, texto, creada_por) ON politica_de_cancelacion TO pedernal_app;
GRANT INSERT (empresa_id, politica_id, horas_antes, porcentaje_que_devuelve, destino_de_lo_no_devuelto) ON tramo_de_cancelacion TO pedernal_app;

ALTER TABLE politica_de_cancelacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE politica_de_cancelacion FORCE ROW LEVEL SECURITY;
CREATE POLICY politica_de_cancelacion_app_leer ON politica_de_cancelacion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY politica_de_cancelacion_app_alta ON politica_de_cancelacion FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
ALTER TABLE tramo_de_cancelacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE tramo_de_cancelacion FORCE ROW LEVEL SECURITY;
CREATE POLICY tramo_de_cancelacion_app_leer ON tramo_de_cancelacion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY tramo_de_cancelacion_app_alta ON tramo_de_cancelacion FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
