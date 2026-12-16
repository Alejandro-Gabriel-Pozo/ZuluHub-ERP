-- 0189_medidas_de_un_plato_del_combo: un plato de la lista de un lugar «a elegir» de un combo (promoción) puede ofrecer VARIAS medidas, y el cliente elige una
-- al vender, al MISMO precio de la promoción (dueño, 15/12/2026: «Sí, cuesta lo mismo con cualquier medida»). Ejemplo: «Café con leche chico o mediano».
-- Especificación: el repositorio de documentos, `11-especificaciones/e8-combos-especificacion.md` (§11.2) y el plan aprobado por Padre el 15/12/2026 (tabla hija).
--
-- Es ADITIVA y compatible hacia atrás:
--  * `candidato_de_componente`: una columna nueva `medidas` con valor por defecto 0 (no reescribe filas en Postgres 18) y dos CHECK que con 0 se cumplen solos.
--    Todo lo guardado sigue igual: un plato con una sola medida la lleva en `variante_opcion_id`, como hasta hoy.
--  * Una tabla nueva, `medida_de_candidato`: las medidas que ofrece un plato cuando son dos o más.
--  * `CREATE OR REPLACE` de tres funciones de 0181, con su cuerpo de 0181 más lo de las medidas (la reversión vuelve el cuerpo de 0181):
--    `conjunto_candidato_validar_alta`, `conjunto_version_cuadra` y `linea_componente_validar_alta`.
--  * Un disparador diferido nuevo sobre la tabla nueva (el mismo cuadre de la versión).
-- Sin relleno de datos. Su reversión es `migraciones/reversiones/0189_revertir_medidas_de_un_plato_del_combo.sql` (frena si algún plato ofrece varias medidas).
--
-- Reglas (las de 0181): ninguna función SECURITY DEFINER; `search_path` fijo y tablas con `public.`; la tabla nueva es de SOLO INSERCIÓN (nadie recibe UPDATE,
-- DELETE ni TRUNCATE y los disparadores los frenan aun al dueño), INSERT por columna, RLS activa y FORZADA con una política por comando, toda única con
-- `empresa_id` y toda clave foránea entre tablas de empresa COMPUESTA. No tiene columna `id` (la regla de `uuidv7()` no aplica).
--
-- Decisiones de diseño (probadas por `test/integracion/combos-medidas-migracion.test.ts`):
--  M1. Una sola medida: sigue en `candidato_de_componente.variante_opcion_id` con `medidas = 0`. Dos o más: `variante_opcion_id` NULL, `medidas` = cuántas y una fila
--      por medida en `medida_de_candidato` (orden 1..n). Nunca las dos formas a la vez (`candidato_medidas_sin_fija_ck`).
--  M2. Cada medida ofrecida es una opción del grupo `VARIANTE` de ESE producto (`medida_de_candidato_incoherente`), sin repetir (clave primaria).
--  M3. Cuadre (C2 de 0181): la cantidad de medidas declarada es EXACTAMENTE la insertada, con órdenes 1..n; no se completa después.
--  M4. Sello de la línea (C5 de 0181): con lista, la unidad vendida es un plato de la lista con su medida fija o con UNA de las medidas que ofrece.

DO $$
BEGIN
  IF to_regclass('public.candidato_de_componente') IS NULL OR to_regclass('public.linea_cuenta_componente') IS NULL
     OR to_regprocedure('public.conjunto_version_cuadra()') IS NULL OR to_regprocedure('public.linea_componente_validar_alta()') IS NULL
     OR to_regprocedure('public.conjunto_candidato_validar_alta()') IS NULL THEN
    RAISE EXCEPTION 'las medidas de un plato del combo requieren 0181 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.medida_de_candidato') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'candidato_de_componente' AND column_name = 'medidas') THEN
    RAISE EXCEPTION 'las medidas de un plato del combo nacen en 0189: alguno de sus objetos ya existe (alguien lo creó a mano); hay que revisarlo antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- M1. El plato de lista declara cuántas medidas ofrece
-- ---------------------------------------------------------------------------------------------
ALTER TABLE candidato_de_componente ADD COLUMN medidas smallint NOT NULL DEFAULT 0;
ALTER TABLE candidato_de_componente ADD CONSTRAINT candidato_medidas_ck CHECK (medidas = 0 OR medidas BETWEEN 2 AND 10);
ALTER TABLE candidato_de_componente ADD CONSTRAINT candidato_medidas_sin_fija_ck CHECK (medidas = 0 OR variante_opcion_id IS NULL);

CREATE TABLE medida_de_candidato (
  empresa_id          uuid NOT NULL,
  version_id          uuid NOT NULL,
  posicion            smallint NOT NULL,
  producto_id         uuid NOT NULL,
  variante_opcion_id  uuid NOT NULL,                 -- una medida que el cliente puede elegir
  orden               smallint NOT NULL,             -- el orden en que se ofrece (1..medidas del plato)
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medida_de_candidato_pkey PRIMARY KEY (empresa_id, version_id, posicion, producto_id, variante_opcion_id),
  CONSTRAINT medida_de_candidato_orden_uk UNIQUE (empresa_id, version_id, posicion, producto_id, orden),
  CONSTRAINT medida_de_candidato_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT medida_de_candidato_candidato_fkey FOREIGN KEY (version_id, posicion, producto_id, empresa_id)
    REFERENCES candidato_de_componente (version_id, posicion, producto_id, empresa_id),
  CONSTRAINT medida_de_candidato_opcion_fkey FOREIGN KEY (variante_opcion_id, producto_id, empresa_id) REFERENCES opcion (id, producto_id, empresa_id),
  CONSTRAINT medida_de_candidato_orden_ck CHECK (orden BETWEEN 1 AND 10)
);

-- ---------------------------------------------------------------------------------------------
-- M2. La medida ofrecida es de la variante de ese plato
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION medida_de_candidato_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.variante_opcion_id AND o.empresa_id = NEW.empresa_id AND o.producto_id = NEW.producto_id AND g.clase = 'VARIANTE'
  ) THEN
    RAISE EXCEPTION 'la medida ofrecida es una opción de la variante del plato'
      USING ERRCODE = '23514', CONSTRAINT = 'medida_de_candidato_incoherente';
  END IF;
  RETURN NEW;
END
$$;

-- C4 de 0181 + M1: un plato con variante activa entra con la medida fijada O con dos o más medidas para elegir.
CREATE OR REPLACE FUNCTION conjunto_candidato_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_producto public.producto%ROWTYPE;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  SELECT * INTO v_producto FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_componente.tipo IS DISTINCT FROM 'ELECCION_EN_SECCION' THEN
    RETURN NEW;  -- las claves foráneas rechazan lo que no existe; el tipo FIJO lo rechaza la cuenta de C2 (candidatos = 0)
  END IF;
  IF v_producto.clase_de_uso = 'CONJUNTO' THEN
    RAISE EXCEPTION 'un combo no lleva otro combo'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_dentro_de_conjunto';
  END IF;
  IF v_producto.clase_de_uso NOT IN ('VENDIBLE', 'REVENTA') OR v_producto.seccion_de_carta_id IS DISTINCT FROM v_componente.seccion_de_carta_id THEN
    RAISE EXCEPTION 'el plato de la lista es de la sección del lugar y se vende'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  IF NEW.variante_opcion_id IS NULL THEN
    -- 0189: con dos o más medidas para elegir, la medida no se fija (vive en `medida_de_candidato`).
    IF NEW.medidas = 0 AND EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                                    WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'un plato con medidas entra a la lista con la medida fijada'
        USING ERRCODE = '23514', CONSTRAINT = 'candidato_medida_no_fijada';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.variante_opcion_id AND o.empresa_id = NEW.empresa_id AND g.clase = 'VARIANTE'
  ) THEN
    RAISE EXCEPTION 'la medida fijada es una opción de la variante del plato'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  RETURN NEW;
END
$$;

-- C2 de 0181 + M3: la versión tiene EXACTAMENTE lo que declara, también las medidas de cada plato, con órdenes 1..n.
CREATE OR REPLACE FUNCTION conjunto_version_cuadra() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_version uuid;
  v_declarados smallint;
BEGIN
  -- Con IF y no con CASE: PL/pgSQL arma la expresión entera y `NEW.id` no existe en la fila de un lugar (ni `NEW.version_id` en la de una versión).
  IF TG_TABLE_NAME = 'version_de_conjunto' THEN
    v_version := NEW.id;
  ELSE
    v_version := NEW.version_id;
  END IF;
  SELECT v.componentes INTO v_declarados FROM public.version_de_conjunto v WHERE v.id = v_version AND v.empresa_id = NEW.empresa_id;
  IF (SELECT count(*) FROM public.componente_de_conjunto c WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id) <> v_declarados
     OR EXISTS (SELECT 1 FROM public.componente_de_conjunto c
                 WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id AND c.posicion > v_declarados)
     OR EXISTS (SELECT 1 FROM public.componente_de_conjunto c
                 WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id
                   AND c.candidatos <> (SELECT count(*) FROM public.candidato_de_componente k
                                         WHERE k.version_id = c.version_id AND k.posicion = c.posicion AND k.empresa_id = c.empresa_id))
     OR EXISTS (SELECT 1 FROM public.candidato_de_componente k
                  JOIN public.componente_de_conjunto c ON c.version_id = k.version_id AND c.posicion = k.posicion AND c.empresa_id = k.empresa_id
                 WHERE k.version_id = v_version AND k.empresa_id = NEW.empresa_id AND k.orden > c.candidatos)
     OR EXISTS (SELECT 1 FROM public.candidato_de_componente k
                 WHERE k.version_id = v_version AND k.empresa_id = NEW.empresa_id
                   AND k.opciones_predefinidas <> (SELECT count(*) FROM public.opcion_predefinida_de_candidato o
                                                    WHERE o.version_id = k.version_id AND o.posicion = k.posicion
                                                      AND o.producto_id = k.producto_id AND o.empresa_id = k.empresa_id))
     -- 0189 (M3): las medidas declaradas de cada plato, exactas y con órdenes 1..n.
     OR EXISTS (SELECT 1 FROM public.candidato_de_componente k
                 WHERE k.version_id = v_version AND k.empresa_id = NEW.empresa_id
                   AND k.medidas <> (SELECT count(*) FROM public.medida_de_candidato m
                                      WHERE m.version_id = k.version_id AND m.posicion = k.posicion
                                        AND m.producto_id = k.producto_id AND m.empresa_id = k.empresa_id))
     OR EXISTS (SELECT 1 FROM public.medida_de_candidato m
                  JOIN public.candidato_de_componente k ON k.version_id = m.version_id AND k.posicion = m.posicion
                                                        AND k.producto_id = m.producto_id AND k.empresa_id = m.empresa_id
                 WHERE m.version_id = v_version AND m.empresa_id = NEW.empresa_id AND m.orden > k.medidas) THEN
    RAISE EXCEPTION 'el contenido de una versión del combo es exactamente el que declara y no se completa después'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_version_incompleta';
  END IF;
  RETURN NULL;
END
$$;

-- C5 de 0181 + M4: con lista, el elegido es un plato de la lista con su medida fija o con una de las medidas que ofrece.
CREATE OR REPLACE FUNCTION linea_componente_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_clase text;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;  -- la clave foránea lo rechaza
  END IF;
  SELECT p.clase_de_uso INTO v_clase FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NEW.unidad > v_componente.cantidad
     OR (v_clase IS NOT NULL AND v_clase NOT IN ('VENDIBLE', 'REVENTA'))
     OR (v_componente.tipo = 'FIJO' AND (NEW.producto_id IS DISTINCT FROM v_componente.producto_id
                                         OR NEW.variante_opcion_id IS DISTINCT FROM v_componente.variante_opcion_id))
     OR (v_componente.tipo = 'ELECCION_EN_SECCION' AND v_componente.candidatos > 0 AND NOT EXISTS (
           SELECT 1 FROM public.candidato_de_componente k
            WHERE k.version_id = NEW.version_id AND k.posicion = NEW.posicion AND k.empresa_id = NEW.empresa_id
              AND k.producto_id = NEW.producto_id
              AND ((k.medidas = 0 AND k.variante_opcion_id IS NOT DISTINCT FROM NEW.variante_opcion_id)
                   -- 0189 (M4): o UNA de las medidas que el plato ofrece para elegir (sin medida no: la medida es obligatoria).
                   OR (k.medidas > 0 AND EXISTS (
                         SELECT 1 FROM public.medida_de_candidato m
                          WHERE m.version_id = k.version_id AND m.posicion = k.posicion AND m.producto_id = k.producto_id
                            AND m.empresa_id = k.empresa_id AND m.variante_opcion_id = NEW.variante_opcion_id)))))
     OR (NEW.variante_version_de_opcion_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM public.version_de_opcion v
            WHERE v.id = NEW.variante_version_de_opcion_id AND v.empresa_id = NEW.empresa_id AND v.opcion_id = NEW.variante_opcion_id)) THEN
    RAISE EXCEPTION 'la unidad sellada no corresponde al contenido del combo vendido'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER medida_de_candidato_alta BEFORE INSERT ON medida_de_candidato FOR EACH ROW EXECUTE FUNCTION medida_de_candidato_validar_alta();
CREATE CONSTRAINT TRIGGER conjunto_version_cuadra_medida AFTER INSERT ON medida_de_candidato
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conjunto_version_cuadra();
-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER medida_de_candidato_solo_insercion BEFORE UPDATE OR DELETE ON medida_de_candidato FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER medida_de_candidato_sin_truncate BEFORE TRUNCATE ON medida_de_candidato FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON medida_de_candidato FROM PUBLIC;
GRANT SELECT ON medida_de_candidato TO pedernal_app;
GRANT INSERT (empresa_id, version_id, posicion, producto_id, variante_opcion_id, orden) ON medida_de_candidato TO pedernal_app;
GRANT INSERT (medidas) ON candidato_de_componente TO pedernal_app;

ALTER TABLE medida_de_candidato ENABLE ROW LEVEL SECURITY;
ALTER TABLE medida_de_candidato FORCE ROW LEVEL SECURITY;
CREATE POLICY medida_de_candidato_app_leer ON medida_de_candidato FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY medida_de_candidato_app_alta ON medida_de_candidato FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
