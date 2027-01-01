-- 0450_perfil_por_empresa: el paquete por rubro y sus palabras, asignados POR EMPRESA (dueño, 01/01/2027: «Perfil por empresa»).
--  * `perfil_de_rubro`: catálogo versionado (módulos que enciende al dar de alta y reemplazos de textos). Solo inserción: cambiar es una versión nueva.
--  * `perfil_de_empresa`: la lista ORDENADA de perfiles de cada empresa (las mezclas). Solo inserción: «la última decisión manda»; lista vacía = sin perfil.
--  * Escribe SOLO la plataforma (administrador). La aplicación solo LEE, y solo lo de su empresa. No hay editor para clientes.
--  * No toca tablas ni datos existentes. Sin filas, todo se ve como hoy.
--  * Reversión: `migraciones/reversiones/0450_revertir_perfil_por_empresa.sql`. FRENA (55000) si hay alguna fila.

CREATE TABLE perfil_de_rubro (
  id          uuid NOT NULL DEFAULT uuidv7(),
  codigo      text NOT NULL CONSTRAINT perfil_de_rubro_codigo_ck CHECK (codigo ~ '^[a-z][a-z0-9_]{1,39}$'),
  numero      integer NOT NULL CONSTRAINT perfil_de_rubro_numero_ck CHECK (numero > 0),
  nombre      text NOT NULL CONSTRAINT perfil_de_rubro_nombre_ck
                CHECK (nombre ~ '^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ][A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ +&-]{0,59}$'),
  vocabulario jsonb NOT NULL DEFAULT '{}' CONSTRAINT perfil_de_rubro_vocabulario_ck CHECK (vocabulario_valido_ampliado(vocabulario)),
  modulos     text[] NOT NULL DEFAULT '{}' CONSTRAINT perfil_de_rubro_modulos_ck CHECK (claves_de_modulo_validas(modulos)),
  motivo      text NOT NULL CONSTRAINT perfil_de_rubro_motivo_ck CHECK (btrim(motivo) <> ''),
  creado_por  text NOT NULL CONSTRAINT perfil_de_rubro_creado_por_ck CHECK (creado_por <> ''),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT perfil_de_rubro_pkey PRIMARY KEY (id),
  CONSTRAINT perfil_de_rubro_numero_uk UNIQUE (codigo, numero)
);

CREATE TABLE perfil_de_empresa (
  id           uuid NOT NULL DEFAULT uuidv7(),
  empresa_id   uuid NOT NULL,
  numero       integer NOT NULL CONSTRAINT perfil_de_empresa_numero_ck CHECK (numero > 0),
  -- Códigos de `perfil_de_rubro`, sin repetir: si dos cambian la misma palabra gana el PRIMERO.
  perfiles     text[] NOT NULL CONSTRAINT perfil_de_empresa_perfiles_ck CHECK (claves_de_modulo_validas(perfiles) AND cardinality(perfiles) <= 5),
  motivo       text NOT NULL CONSTRAINT perfil_de_empresa_motivo_ck CHECK (btrim(motivo) <> ''),
  asignado_por text NOT NULL CONSTRAINT perfil_de_empresa_asignado_por_ck CHECK (asignado_por <> ''),
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT perfil_de_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT perfil_de_empresa_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT perfil_de_empresa_numero_uk UNIQUE (empresa_id, numero)
);

CREATE FUNCTION perfil_de_rubro_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_siguiente integer;
BEGIN
  SELECT coalesce(max(p.numero), 0) + 1 INTO v_siguiente FROM public.perfil_de_rubro p WHERE p.codigo = NEW.codigo;
  IF NEW.numero IS DISTINCT FROM v_siguiente THEN
    RAISE EXCEPTION 'el número de la versión del perfil tiene que ser %', v_siguiente
      USING ERRCODE = '23514', CONSTRAINT = 'perfil_de_rubro_numero_invalido';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION perfil_de_empresa_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_siguiente integer;
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(NEW.perfiles) AS c
              WHERE NOT EXISTS (SELECT 1 FROM public.perfil_de_rubro p WHERE p.codigo = c)) THEN
    RAISE EXCEPTION 'un perfil de la lista no existe'
      USING ERRCODE = '23514', CONSTRAINT = 'perfil_de_empresa_perfil_inexistente';
  END IF;
  SELECT coalesce(max(e.numero), 0) + 1 INTO v_siguiente FROM public.perfil_de_empresa e WHERE e.empresa_id = NEW.empresa_id;
  IF NEW.numero IS DISTINCT FROM v_siguiente THEN
    RAISE EXCEPTION 'el número de la asignación tiene que ser %', v_siguiente
      USING ERRCODE = '23514', CONSTRAINT = 'perfil_de_empresa_numero_invalido';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER perfil_de_rubro_alta BEFORE INSERT ON perfil_de_rubro FOR EACH ROW EXECUTE FUNCTION perfil_de_rubro_validar_alta();
CREATE TRIGGER perfil_de_rubro_solo_insercion BEFORE UPDATE ON perfil_de_rubro FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER perfil_de_rubro_sin_borrado BEFORE DELETE ON perfil_de_rubro FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER perfil_de_rubro_sin_truncate BEFORE TRUNCATE ON perfil_de_rubro FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER perfil_de_empresa_alta BEFORE INSERT ON perfil_de_empresa FOR EACH ROW EXECUTE FUNCTION perfil_de_empresa_validar_alta();
CREATE TRIGGER perfil_de_empresa_solo_insercion BEFORE UPDATE ON perfil_de_empresa FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER perfil_de_empresa_sin_borrado BEFORE DELETE ON perfil_de_empresa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER perfil_de_empresa_sin_truncate BEFORE TRUNCATE ON perfil_de_empresa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

GRANT SELECT (id, codigo, numero, nombre, vocabulario, modulos) ON perfil_de_rubro TO pedernal_app;
GRANT SELECT (id, empresa_id, numero, perfiles) ON perfil_de_empresa TO pedernal_app;
GRANT SELECT ON perfil_de_rubro, perfil_de_empresa TO pedernal_plataforma;
GRANT INSERT (id, codigo, numero, nombre, vocabulario, modulos, motivo, creado_por) ON perfil_de_rubro TO pedernal_plataforma;
GRANT INSERT (id, empresa_id, numero, perfiles, motivo, asignado_por) ON perfil_de_empresa TO pedernal_plataforma;

ALTER TABLE perfil_de_rubro ENABLE ROW LEVEL SECURITY;
ALTER TABLE perfil_de_rubro FORCE ROW LEVEL SECURITY;
ALTER TABLE perfil_de_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE perfil_de_empresa FORCE ROW LEVEL SECURITY;

CREATE POLICY perfil_de_empresa_app_leer ON perfil_de_empresa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
-- De un perfil, la aplicación solo ve los que su empresa tiene (o tuvo) asignados.
CREATE POLICY perfil_de_rubro_app_leer ON perfil_de_rubro FOR SELECT TO pedernal_app
  USING (EXISTS (SELECT 1 FROM perfil_de_empresa e
                  WHERE e.empresa_id = (SELECT app_empresa_id()) AND perfil_de_rubro.codigo = ANY (e.perfiles)));

CREATE POLICY perfil_de_rubro_plataforma_leer ON perfil_de_rubro FOR SELECT TO pedernal_plataforma USING (true);
CREATE POLICY perfil_de_rubro_plataforma_con_actor ON perfil_de_rubro AS RESTRICTIVE FOR SELECT TO pedernal_plataforma
  USING ((SELECT plataforma_actor_vigente()));
CREATE POLICY perfil_de_rubro_plataforma_alta ON perfil_de_rubro FOR INSERT TO pedernal_plataforma
  WITH CHECK (creado_por = (SELECT app_actor_plataforma()));
CREATE POLICY perfil_de_rubro_plataforma_admin_alta ON perfil_de_rubro AS RESTRICTIVE FOR INSERT TO pedernal_plataforma
  WITH CHECK ((SELECT admin_plataforma_con_rol(ARRAY['ADMIN'])));
CREATE POLICY perfil_de_empresa_plataforma_leer ON perfil_de_empresa FOR SELECT TO pedernal_plataforma USING (true);
CREATE POLICY perfil_de_empresa_plataforma_con_actor ON perfil_de_empresa AS RESTRICTIVE FOR SELECT TO pedernal_plataforma
  USING ((SELECT plataforma_actor_vigente()));
CREATE POLICY perfil_de_empresa_plataforma_alta ON perfil_de_empresa FOR INSERT TO pedernal_plataforma
  WITH CHECK (asignado_por = (SELECT app_actor_plataforma()));
CREATE POLICY perfil_de_empresa_plataforma_admin_alta ON perfil_de_empresa AS RESTRICTIVE FOR INSERT TO pedernal_plataforma
  WITH CHECK ((SELECT admin_plataforma_con_rol(ARRAY['ADMIN'])));

-- El rol de plataforma de SOLO LECTURA (0164) lee lo mismo que el de plataforma.
GRANT SELECT ON perfil_de_rubro, perfil_de_empresa TO pedernal_plataforma_lectura;
CREATE POLICY lectura_perfil_de_rubro_plataforma_leer ON perfil_de_rubro FOR SELECT TO pedernal_plataforma_lectura USING (true);
CREATE POLICY lectura_perfil_de_rubro_plataforma_con_actor ON perfil_de_rubro AS RESTRICTIVE FOR SELECT TO pedernal_plataforma_lectura
  USING ((SELECT plataforma_actor_vigente()));
CREATE POLICY lectura_perfil_de_empresa_plataforma_leer ON perfil_de_empresa FOR SELECT TO pedernal_plataforma_lectura USING (true);
CREATE POLICY lectura_perfil_de_empresa_plataforma_con_actor ON perfil_de_empresa AS RESTRICTIVE FOR SELECT TO pedernal_plataforma_lectura
  USING ((SELECT plataforma_actor_vigente()));
