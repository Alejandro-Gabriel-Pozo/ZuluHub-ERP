-- 0481_sitio_de_empresa: el contenido del sitio institucional de UNA empresa (DEC-DOM-003, SUPUESTO). ADITIVA: una tabla nueva y sus funciones; nace apagado (publicado = false).
DO $$
BEGIN
  IF to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION '0481 requiere 0001 y 0043 aplicadas antes y Postgres 18' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.sitio_de_empresa') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla sitio_de_empresa ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Texto de varios párrafos, por lista de permitidos (copia de `textoDelSitioDesdeTexto`). Suma a la lista de catálogo, solo para este texto, `@ ‘ • ◦ ▪ · …`, los emojis
-- enteros (SUPUESTO, DEC-DOM-004) y el renglón que empieza con «- ». Se admiten líneas en blanco sueltas, nunca al principio ni al final.
CREATE FUNCTION texto_de_parrafos_valido(t text, p_maximo integer) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN t IS NULL OR p_maximo IS NULL OR char_length(t) NOT BETWEEN 1 AND p_maximo THEN false
    ELSE t = btrim(t, E'\n') AND strpos(t, E'\n\n\n') = 0
      AND NOT EXISTS (
        SELECT 1
          FROM regexp_split_to_table(t, E'\n') AS l(linea),
               LATERAL (SELECT regexp_replace(
                 l.linea,
                 '[0-9#*]\ufe0f\u20e3|[\u00a9\u00ae\u203c\u2049\u2122\u2139\u2194-\u21aa\u231a-\u23fa\u24c2\u25aa-\u27bf\u2934\u2935\u2b05-\u2b55\u3030\u303d\u3297\u3299\U0001f000-\U0001faff]\ufe0f?[\U0001f3fb-\U0001f3ff]?(\u200d[\u2194-\u27bf\u2b05-\u2b55\U0001f000-\U0001faff]\ufe0f?[\U0001f3fb-\U0001f3ff]?)*',
                 '', 'g') AS sin_emojis) AS r
         WHERE l.linea <> '' AND NOT (
           l.linea = btrim(l.linea)
           AND left(l.linea, 1) <> '+' AND (left(l.linea, 1) <> '-' OR left(l.linea, 2) = '- ')
           AND r.sin_emojis ~ '^[A-Za-zÀ-ÖØ-öø-ÿŠšŒœŽžŸ0-9 .,&/()°+:;"#ºª’“”–—«»®™¿¡?!%$@‘•◦▪·…'' -]*$'
         )
      )
  END
$$;
GRANT EXECUTE ON FUNCTION texto_de_parrafos_valido(text, integer) TO pedernal_app;

CREATE TABLE sitio_de_empresa (
  id             uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: idempotencia del alta
  empresa_id     uuid NOT NULL,
  titulo         text NOT NULL CONSTRAINT sitio_de_empresa_titulo_ck CHECK (texto_de_catalogo_valido(titulo, 60)),
  titulo_de_sucursales text CONSTRAINT sitio_de_empresa_titulo_de_sucursales_ck CHECK (titulo_de_sucursales IS NULL OR texto_de_catalogo_valido(titulo_de_sucursales, 60)),
  publicado      boolean NOT NULL DEFAULT false,   -- nace apagado: publicar es un acto aparte
  texto          text CONSTRAINT sitio_de_empresa_texto_ck CHECK (texto IS NULL OR texto_de_parrafos_valido(texto, 1500)),
  creado_por     uuid NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT sitio_de_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT sitio_de_empresa_empresa_uk UNIQUE (empresa_id),   -- dos altas a la vez: queda una
  CONSTRAINT sitio_de_empresa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT sitio_de_empresa_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id)
);

CREATE FUNCTION sitio_de_empresa_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un sitio no cambia' USING ERRCODE = '23514', CONSTRAINT = 'sitio_de_empresa_identidad_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER sitio_de_empresa_cambio BEFORE UPDATE ON sitio_de_empresa FOR EACH ROW EXECUTE FUNCTION sitio_de_empresa_validar();
CREATE TRIGGER sitio_de_empresa_version BEFORE UPDATE ON sitio_de_empresa FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER sitio_de_empresa_sin_borrado BEFORE DELETE ON sitio_de_empresa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER sitio_de_empresa_sin_truncate BEFORE TRUNCATE ON sitio_de_empresa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON sitio_de_empresa FROM PUBLIC;
GRANT SELECT ON sitio_de_empresa TO pedernal_app;
GRANT INSERT (id, empresa_id, titulo, titulo_de_sucursales, texto, creado_por) ON sitio_de_empresa TO pedernal_app;
GRANT UPDATE (titulo, titulo_de_sucursales, texto, publicado) ON sitio_de_empresa TO pedernal_app;

ALTER TABLE sitio_de_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE sitio_de_empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY sitio_de_empresa_app_leer ON sitio_de_empresa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY sitio_de_empresa_app_alta ON sitio_de_empresa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND creado_por = (SELECT app_persona_id()));
CREATE POLICY sitio_de_empresa_app_cambiar ON sitio_de_empresa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
