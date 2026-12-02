-- 0126_ficha_de_opcion: la ficha de una opción por EMPRESA (un texto breve que dice qué lleva «Rosa», «Puré mixto»…) y el vínculo de cada opción con su ficha.
-- Aditiva: una tabla nueva y UNA columna nullable en `opcion`; no toca datos ni cambia nada de lo que ya hay. NO es una biblioteca de elecciones (decisión 133): el grupo, el
-- recargo y lo que consume cada opción siguen siendo de cada producto; la ficha solo guarda el texto que el cliente lee, para escribirlo una vez y no copiarlo en cada plato.
-- Decisión del dueño: 02/12/2026 (descripción por opción en la tarjeta del plato, camino «B»: ficha por empresa).
--
-- Reglas (las de 0025, 0043 y 0079):
--  * Nace en forma final. Ninguna función SECURITY DEFINER; toda función fija `search_path` y nace sin EXECUTE para PUBLIC.
--  * Nadie recibe DELETE ni TRUNCATE (los disparadores lo frenan aun al dueño): una ficha se desactiva. Lo que identifica a la ficha (grupo, nombre) no cambia nunca; solo se
--    reescribe la descripción o se desactiva.
--  * RLS activa y FORZADA; una política por comando. INSERT y UPDATE por columna. Toda única lleva `empresa_id`; toda clave foránea entre tablas de empresa es COMPUESTA.
--  * Dinero: no hay. Fechas: `timestamptz` (UTC).
--  * Reversión aparte y revisada: `migraciones/reversiones/0126_revertir_ficha_de_opcion.sql` (frena si hay fichas o vínculos sin confirmación).
--  * DEPENDE de 0001, 0005, 0007, 0025 y 0043 (carta pública); se comprueba al empezar.
--
-- Decisiones de diseño (las prueba un test de integración):
--  O1. Una ficha es única por (empresa, grupo, nombre): `grupo_clave` y `nombre_clave` son las CLAVES de los nombres (las mismas de `grupo_de_elecciones.nombre_clave` y
--      `opcion.nombre_clave`). Dos altas simultáneas de la misma ficha: gana una (la otra recibe `ficha_de_opcion_nombre_uk`).
--  O2. El vínculo `opcion.ficha_id` es por id, no por nombre: renombrar una opción no lo rompe. La base exige que la ficha sea de la misma empresa (clave foránea compuesta) y que
--      su grupo y su nombre coincidan con los de la opción (`opcion_ficha_no_coincide`): «Rosa» no se vincula a «Crema». Una ficha desactivada no se vincula (pero las que ya
--      estaban vinculadas siguen: la carta pública simplemente no muestra su texto).
--  O3. La descripción es de una línea, de 1 a 120 caracteres, con la lista de PERMITIDOS de los textos de catálogo (`texto_de_catalogo_valido`: la misma función que el nombre
--      del producto; el largo máximo vive UNA vez en `src/primitivas/texto/descripcion-de-opcion.ts` y una prueba compara las dos).
--  O4. Lectura pública: el rol público lee, por columna, solo las fichas de la empresa de la carta en línea cuyo `codigo` es `app.codigo_de_carta` (como 0043 y 0079) y, de la
--      opción, el vínculo `ficha_id`. No se publica nada más de la ficha (ni quién la creó ni cuándo).

DO $$
BEGIN
  IF to_regclass('public.opcion') IS NULL OR to_regclass('public.grupo_de_elecciones') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regclass('public.carta_publica') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'la ficha de opción requiere 0001, 0005, 0007, 0025 y 0043 aplicadas antes (faltan la opción, la carta pública o las funciones base)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.ficha_de_opcion') IS NOT NULL THEN
    RAISE EXCEPTION 'la ficha de opción nace en 0126: la tabla ficha_de_opcion ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'opcion' AND column_name = 'ficha_id') THEN
    RAISE EXCEPTION 'el vínculo con la ficha nace en 0126: opcion.ficha_id ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE ficha_de_opcion (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  grupo_clave    text NOT NULL CONSTRAINT ficha_de_opcion_grupo_clave_ck CHECK (char_length(grupo_clave) BETWEEN 1 AND 240),
  nombre         text NOT NULL CONSTRAINT ficha_de_opcion_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  nombre_clave   text NOT NULL CONSTRAINT ficha_de_opcion_nombre_clave_ck CHECK (char_length(nombre_clave) BETWEEN 1 AND 240),
  descripcion    text NOT NULL CONSTRAINT ficha_de_opcion_descripcion_ck CHECK (texto_de_catalogo_valido(descripcion, 120)),
  activa         boolean NOT NULL DEFAULT true,
  creado_por     uuid REFERENCES persona (id),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT ficha_de_opcion_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT ficha_de_opcion_nombre_uk UNIQUE (empresa_id, grupo_clave, nombre_clave)
);

ALTER TABLE opcion ADD COLUMN ficha_id uuid;
ALTER TABLE opcion ADD CONSTRAINT opcion_ficha_fkey FOREIGN KEY (ficha_id, empresa_id) REFERENCES ficha_de_opcion (id, empresa_id);
CREATE INDEX opcion_ficha_ix ON opcion (empresa_id, ficha_id) WHERE ficha_id IS NOT NULL;

-- Disparadores: invariantes que la base impone aunque el código se olvide. `_cambio` corre antes que `_version` (orden alfabético).
CREATE FUNCTION ficha_de_opcion_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.grupo_clave IS DISTINCT FROM OLD.grupo_clave
     OR NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.nombre_clave IS DISTINCT FROM OLD.nombre_clave OR NEW.creado_por IS DISTINCT FROM OLD.creado_por THEN
    RAISE EXCEPTION 'lo que identifica a una ficha (grupo y nombre) no cambia: solo se reescribe la descripción o se desactiva'
      USING ERRCODE = '23514', CONSTRAINT = 'ficha_de_opcion_identidad_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- El vínculo de una opción con su ficha: la ficha tiene que ser del mismo grupo y del mismo nombre (por clave) y estar activa al vincular. Corre al insertar la opción y
-- cada vez que se cambia el vínculo; no mira otra cosa (renombrar o desactivar la opción no toca la ficha).
CREATE FUNCTION opcion_ficha_coincide() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_grupo_clave text;
  v_ficha RECORD;
BEGIN
  IF NEW.ficha_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.ficha_id IS NOT DISTINCT FROM OLD.ficha_id THEN
    RETURN NEW;
  END IF;
  SELECT g.nombre_clave INTO v_grupo_clave FROM public.grupo_de_elecciones g WHERE g.id = NEW.grupo_id AND g.empresa_id = NEW.empresa_id;
  SELECT f.grupo_clave, f.nombre_clave, f.activa INTO v_ficha FROM public.ficha_de_opcion f WHERE f.id = NEW.ficha_id AND f.empresa_id = NEW.empresa_id;
  IF v_grupo_clave IS NULL OR v_ficha.grupo_clave IS NULL OR v_ficha.grupo_clave <> v_grupo_clave OR v_ficha.nombre_clave <> NEW.nombre_clave THEN
    RAISE EXCEPTION 'la ficha no corresponde al grupo y al nombre de la opción'
      USING ERRCODE = '23514', CONSTRAINT = 'opcion_ficha_no_coincide';
  END IF;
  IF NOT v_ficha.activa THEN
    RAISE EXCEPTION 'una ficha desactivada no se vincula a una opción'
      USING ERRCODE = '23514', CONSTRAINT = 'opcion_ficha_desactivada';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER ficha_de_opcion_cambio BEFORE UPDATE ON ficha_de_opcion
  FOR EACH ROW EXECUTE FUNCTION ficha_de_opcion_validar();
CREATE TRIGGER ficha_de_opcion_version BEFORE UPDATE ON ficha_de_opcion
  FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER opcion_ficha_coincide_alta BEFORE INSERT ON opcion
  FOR EACH ROW EXECUTE FUNCTION opcion_ficha_coincide();
CREATE TRIGGER opcion_ficha_coincide_cambio BEFORE UPDATE OF ficha_id ON opcion
  FOR EACH ROW EXECUTE FUNCTION opcion_ficha_coincide();

CREATE TRIGGER ficha_de_opcion_sin_borrado BEFORE DELETE ON ficha_de_opcion
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER ficha_de_opcion_sin_truncate BEFORE TRUNCATE ON ficha_de_opcion
  FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

-- Privilegios: por columna; nadie recibe DELETE ni TRUNCATE.
REVOKE ALL ON ficha_de_opcion FROM PUBLIC;
REVOKE ALL ON FUNCTION ficha_de_opcion_validar(), opcion_ficha_coincide() FROM PUBLIC;

GRANT SELECT ON ficha_de_opcion TO pedernal_app;
GRANT INSERT (id, empresa_id, grupo_clave, nombre, nombre_clave, descripcion, activa, creado_por) ON ficha_de_opcion TO pedernal_app;
GRANT UPDATE (descripcion, activa) ON ficha_de_opcion TO pedernal_app;
GRANT INSERT (ficha_id) ON opcion TO pedernal_app;
GRANT UPDATE (ficha_id) ON opcion TO pedernal_app;

-- El rol público: solo lo que la carta necesita, por columna.
GRANT SELECT (id, empresa_id, nombre, descripcion, activa) ON ficha_de_opcion TO pedernal_publico;
GRANT SELECT (ficha_id) ON opcion TO pedernal_publico;

ALTER TABLE ficha_de_opcion ENABLE ROW LEVEL SECURITY;
ALTER TABLE ficha_de_opcion FORCE ROW LEVEL SECURITY;

CREATE POLICY ficha_de_opcion_app_leer ON ficha_de_opcion FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ficha_de_opcion_app_alta ON ficha_de_opcion FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND creado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
CREATE POLICY ficha_de_opcion_app_cambiar ON ficha_de_opcion FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- Rol público: las fichas de la empresa de la carta con ese código (en línea).
CREATE POLICY ficha_de_opcion_publico_leer ON ficha_de_opcion FOR SELECT TO pedernal_publico
  USING (EXISTS (
    SELECT 1 FROM public.carta_publica c
     WHERE c.codigo = current_setting('app.codigo_de_carta', true) AND c.estado = 'EN_LINEA' AND c.empresa_id = ficha_de_opcion.empresa_id
  ));
