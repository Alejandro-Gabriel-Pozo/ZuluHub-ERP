-- 0123_nombre_de_direccion_de_la_carta: la carta en línea puede tener un NOMBRE de dirección elegido por la empresa (`https://<host>/<nombre>`), único dentro de la marca, además de su código de siempre.
-- Diseño (DEC-CAT-017): el nombre es opcional y el código NO cambia nunca (el QR impreso con el código sigue andando aunque el nombre se cambie o se quite). Forma: minúsculas, dígitos y guiones sueltos (nunca
-- al principio, al final ni dobles), de 3 a 21 caracteres: 21 es uno menos que el código más corto (22), así que un nombre nunca se confunde con un código. Una lista cerrada de nombres reservados (las rutas
-- fijas de la web) no se puede elegir. La unicidad es por MARCA (la marca es la dueña del host compartido), por eso la carta copia el id de su marca (`marca_id`).
--
-- QUÉ CAMBIA (aditivo): dos columnas que admiten vacío en `carta_publica` (`nombre_de_direccion` y `marca_id`), dos funciones de validación, tres restricciones (forma del nombre, nombre sólo con marca, único
-- por marca), un disparador que fija `marca_id` desde la empresa (nadie lo escribe: la aplicación ni siquiera tiene permiso sobre esa columna, y si alguien lo mandara el disparador lo pisa) y una política de
-- lectura pública por nombre. Los permisos por columna: la aplicación escribe `nombre_de_direccion`; el rol público la lee. Ninguna fila existente cambia (todas quedan sin nombre; `marca_id` se completa
-- sola la próxima vez que se escriba la carta: sólo importa cuando hay nombre, y la restricción lo exige).
-- QUÉ NO CAMBIA: ninguna otra política ni permiso. Con el código anterior y esta base todo anda igual (no escribe esa columna ni la pide). `tenant.marca_id` no cambia nunca (0007, P4), así que `marca_id` no se desactualiza.
-- Lectura pública por nombre: SIN subconsultas ni SECURITY DEFINER (la lección de 0122: una subconsulta a tablas con política da 42P17). Compara columnas de la propia fila con tres variables locales
-- de la transacción (`app.nombre_de_carta`, `app.marca_del_host` y `app.empresa_del_nombre`); sólo ve cartas EN_LINEA, sólo de la marca del host (y de la empresa si el host es de una empresa; usa SU variable `app.empresa_del_nombre` y no la de la raíz del host, para no activar la política de 0096), y sólo las que
-- tienen ese nombre. Sin las variables, cero filas (cierra).
-- Reversión: `migraciones/reversiones/0123_revertir_nombre_de_direccion_de_la_carta.sql` (FRENA si alguna carta tiene nombre de dirección; sin nombres, quita todo). DEPENDE de 0043, 0077 y 0007; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.carta_publica') IS NULL OR to_regclass('public.marca') IS NULL OR to_regclass('public.tenant') IS NULL THEN
    RAISE EXCEPTION '0123 necesita 0043 y 0007 (carta_publica, marca o tenant no existen)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.imagen_externa_valida(text, text, text, text, text)') IS NULL THEN
    RAISE EXCEPTION '0123 necesita 0077 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_publico') THEN
    RAISE EXCEPTION '0123 necesita el rol pedernal_publico (0007)' USING ERRCODE = '55000';
  END IF;
END
$$;

-- La forma del nombre y la lista de reservados (portal; api; las carpetas de `s`: app, carta, landing, neutra; 404). Lo que la forma ya excluye no se repite: `s` (muy corto), `_next`, `favicon.ico`, `robots.txt` y `sitemap.xml` (guion bajo y punto): copia de `src/primitivas/texto/nombre-de-direccion-de-carta.ts` (una prueba espejo las compara).
CREATE OR REPLACE FUNCTION nombre_de_direccion_valido(t text) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT t IS NOT NULL
    AND char_length(t) BETWEEN 3 AND 21
    AND t ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND t NOT IN ('portal', 'api', 'app', 'carta', 'landing', 'neutra', '404')
$$;

GRANT EXECUTE ON FUNCTION nombre_de_direccion_valido(text) TO pedernal_app;

ALTER TABLE carta_publica
  ADD COLUMN IF NOT EXISTS nombre_de_direccion text,
  ADD COLUMN IF NOT EXISTS marca_id uuid REFERENCES marca (id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_nombre_de_direccion_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_nombre_de_direccion_ck
      CHECK (nombre_de_direccion IS NULL OR nombre_de_direccion_valido(nombre_de_direccion));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_nombre_con_marca_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_nombre_con_marca_ck
      CHECK (nombre_de_direccion IS NULL OR marca_id IS NOT NULL);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS carta_publica_nombre_de_direccion_uk ON carta_publica (marca_id, nombre_de_direccion)
  WHERE nombre_de_direccion IS NOT NULL;

-- `marca_id` sale SIEMPRE de la empresa de la carta (empresa -> tenant -> marca), en cada alta y cada cambio, valga lo que valga lo que se mande. No es SECURITY DEFINER: corre con quien escribe, que lee su propia
-- empresa y su propio tenant (políticas de 0001); una escritura fuera de la empresa del actor ya la rechazan las políticas de `carta_publica`.
CREATE OR REPLACE FUNCTION carta_publica_fijar_marca() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  SELECT t.marca_id INTO NEW.marca_id FROM empresa e JOIN tenant t ON t.id = e.tenant_id WHERE e.id = NEW.empresa_id;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS carta_publica_marca_de_la_empresa ON carta_publica;
CREATE TRIGGER carta_publica_marca_de_la_empresa BEFORE INSERT OR UPDATE ON carta_publica
  FOR EACH ROW EXECUTE FUNCTION carta_publica_fijar_marca();

GRANT INSERT (nombre_de_direccion) ON carta_publica TO pedernal_app;
GRANT UPDATE (nombre_de_direccion) ON carta_publica TO pedernal_app;
GRANT SELECT (nombre_de_direccion) ON carta_publica TO pedernal_publico;

DROP POLICY IF EXISTS carta_publica_publico_leer_por_nombre ON carta_publica;
CREATE POLICY carta_publica_publico_leer_por_nombre ON carta_publica FOR SELECT TO pedernal_publico
  USING (
    estado = 'EN_LINEA'
    AND nombre_de_direccion IS NOT NULL
    AND nombre_de_direccion = nullif(current_setting('app.nombre_de_carta', true), '')
    AND marca_id::text = nullif(current_setting('app.marca_del_host', true), '')
    AND (nullif(current_setting('app.empresa_del_nombre', true), '') IS NULL
         OR empresa_id::text = nullif(current_setting('app.empresa_del_nombre', true), ''))
  );
