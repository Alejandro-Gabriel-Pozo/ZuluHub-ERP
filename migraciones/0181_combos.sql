-- 0181_combos: los COMBOS (E8). Un combo es un producto de clase de uso `CONJUNTO` con un solo precio y un CONTENIDO VERSIONADO (solo inserción): lugares fijos o
-- «a elegir en una sección de la carta», con lista opcional de platos permitidos, medida fijada y opción predefinida por plato (E8 §3 y §11, ampliación del dueño
-- del 16/11/2026). La línea de la cuenta de un combo SELLA la versión vendida, la elección de cada unidad de cada lugar (producto, medida con su versión, precio de
-- lista y alícuota) y las opciones de cada una. Especificación: el repositorio de documentos, `11-especificaciones/e8-combos-especificacion.md` (§3.1, §11.3) y las decisiones del
-- registro DEC-CAT-053, DEC-CAT-054 y DEC-VEN-110.
--
-- Es ADITIVA y compatible hacia atrás:
--  * `producto`: el CHECK de la clase de uso SUMA el valor `CONJUNTO` (superconjunto: ninguna fila existente cambia) y un CHECK nuevo que solo mira las filas
--    `CONJUNTO` (no hay ninguna). Re-crear y agregar un CHECK valida toda la tabla: toma ACCESS EXCLUSIVE sobre `producto` un instante (tabla chica; se migra
--    fuera de horario con `migrar.yml`, como siempre). `se_vende` NO cambia: un combo tiene `se_vende = false` (no tiene alícuota propia) y lo venden sus propios casos de uso.
--  * `precio_de_venta_validar()`: mismo cuerpo de 0025 con UN cambio, `CONJUNTO` admite precio (el precio del combo).
--  * `linea_cuenta`: un disparador de restricción NUEVO, diferido (no reemplaza ninguno): una línea de un producto `CONJUNTO` tiene sus sellos completos.
--  * Siete tablas nuevas.
-- Sin relleno de datos. Su reversión es `migraciones/reversiones/0181_revertir_combos.sql` (frena si hay datos de combos: avisar al dueño antes de correrla).
--
-- Reglas de esta migración (las mismas de 0025, 0028 y 0171):
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Las siete tablas son de SOLO INSERCIÓN: nadie recibe UPDATE, DELETE ni TRUNCATE y los disparadores los frenan aun al dueño de la base. Un combo se pausa
--    (producto inactivo) y su contenido se reemplaza con una versión nueva; nada se borra. INSERT por columna. RLS activa y FORZADA; una política por comando.
--    Solo la aplicación recibe privilegios.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: un producto, una opción, una sección o una
--    versión de otra empresa no se pueden usar.
--  * `version_de_conjunto.id` nace con `DEFAULT uuidv7()` (regla de CLAUDE.md desde 0180); las demás tablas no tienen columna `id`.
--  * DEPENDE de 0001, 0025, 0028, 0036, 0038 y 0075; se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/combos-migracion.test.ts`):
--  C1. Clase de uso `CONJUNTO` (DEC-CAT-053), no una columna aparte: todo lo que hoy filtra por `clase_de_uso IN ('VENDIBLE','REVENTA')` (la carta pública, `se_vende`,
--      los grupos de opciones, la receta, el artículo de stock, el consumo de opciones) deja AFUERA al combo sin tocarlo. `producto_clase_sin_venta_ck` (0025) ya
--      le prohíbe alícuota, sección, nombre de cocina y descripción, y `producto_forma_de_venta_sin_venta_ck` le fija venta en la unidad base con paso 1;
--      `producto_conjunto_ck` agrega que la unidad base es `UNIDAD`. La clase no cambia nunca (`producto_validar`, 0170: solo VENDIBLE ↔ REVENTA).
--  C2. El contenido de una versión NO se completa después: la versión declara cuántos lugares tiene, cada lugar cuántos platos de lista y cada plato cuántas
--      opciones predefinidas; `conjunto_version_cuadra` (diferido) exige al confirmar que lo insertado coincide EXACTO, con posiciones 1..n. Una fila agregada en
--      otra transacción rompe la cuenta y se rechaza.
--  C3. Lugar FIJO: un producto que se vende (VENDIBLE o REVENTA, nunca otro combo) con medida fija opcional (una opción de SU grupo `VARIANTE`). Lugar
--      ELECCION_EN_SECCION: una sección de la carta; con `candidatos = 0` rige toda la sección, con `candidatos > 0` solo los platos de `candidato_de_componente`.
--  C4. Plato de lista: es de la sección del lugar al guardarse, se vende, y si tiene una variante activa lleva la medida fijada (una opción de su grupo
--      `VARIANTE`). Opción predefinida: una por grupo, de un grupo `INCLUIDA` de ESE producto; nunca `ADICIONAL` (PP-3: sin recargos dentro del combo).
--  C5. La línea del combo: `linea_cuenta_conjunto` dice qué versión se vendió; `linea_cuenta_componente` tiene EXACTAMENTE una fila por (lugar, unidad) de esa
--      versión, con el producto elegido, su medida y la versión de la medida, su precio de lista (el peso del reparto, sin recargos) y su alícuota;
--      `componente_de_linea_opcion` las opciones INCLUIDA de cada una (elegidas o predefinidas). La cantidad de la línea es 1 (S-2).
--  C6. Restricción B mientras PP-1 siga pendiente del contador (DEC-VEN-110): todas las unidades de una línea de combo tienen la MISMA alícuota y es la de la línea.
--      Así el ticket, la factura y fiscal no cambian (un renglón, a la alícuota de la línea). Pasar a A es otra migración (relajar esta regla y sumar las partes por
--      alícuota): los pesos y alícuotas sellados acá alcanzan para calcularlas, no hay que rehacer nada.
--  C7. Una copia de una línea de combo (unir o dividir cuentas del salón, `linea_copiada`) lleva los MISMOS sellos que la origen. Sin eso, dividir una mesa
--      perdería qué se eligió (fail closed: el salón no puede trasladar un combo hasta copiar sus sellos).

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.producto') IS NULL
     OR to_regclass('public.precio_de_venta') IS NULL OR to_regclass('public.seccion_de_carta') IS NULL OR to_regclass('public.opcion') IS NULL
     OR to_regclass('public.grupo_de_elecciones') IS NULL OR to_regclass('public.version_de_opcion') IS NULL
     OR to_regclass('public.linea_cuenta') IS NULL OR to_regclass('public.linea_copiada') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION 'los combos requieren 0001, 0025, 0028, 0036 y 0038 aplicadas antes (producto, precios, opciones, línea de la cuenta y copias del salón) y Postgres 18 (uuidv7)'
      USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'linea_cuenta' AND column_name = 'variante_version_de_opcion_id') THEN
    RAISE EXCEPTION 'los combos requieren 0036 aplicada antes (linea_cuenta.variante_version_de_opcion_id)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.version_de_conjunto') IS NOT NULL OR to_regclass('public.componente_de_conjunto') IS NOT NULL
     OR to_regclass('public.candidato_de_componente') IS NOT NULL OR to_regclass('public.opcion_predefinida_de_candidato') IS NOT NULL
     OR to_regclass('public.linea_cuenta_conjunto') IS NOT NULL OR to_regclass('public.linea_cuenta_componente') IS NOT NULL
     OR to_regclass('public.componente_de_linea_opcion') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'producto_conjunto_ck') THEN
    RAISE EXCEPTION 'los combos nacen en 0181: alguno de sus objetos ya existe (alguien lo creó a mano); hay que revisarlo antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- C1. Producto: la clase de uso CONJUNTO
-- ---------------------------------------------------------------------------------------------
-- Superconjunto de la lista de 0025: ninguna fila existente deja de cumplirla.
ALTER TABLE producto DROP CONSTRAINT producto_clase_de_uso_ck;
ALTER TABLE producto ADD CONSTRAINT producto_clase_de_uso_ck
  CHECK (clase_de_uso IN ('MATERIA_PRIMA', 'INSUMO', 'REVENTA', 'ELABORADO', 'VENDIBLE', 'CONJUNTO'));
-- Un combo se cuenta y se vende por unidad (la línea es 1 unidad, S-2). Lo demás ya lo fijan `producto_clase_sin_venta_ck` y `producto_forma_de_venta_sin_venta_ck`.
ALTER TABLE producto ADD CONSTRAINT producto_conjunto_ck CHECK (clase_de_uso <> 'CONJUNTO' OR unidad_base_id = 'UNIDAD');

-- El precio del combo: mismo cuerpo de 0025 salvo la lista de clases que admiten precio (suma CONJUNTO).
CREATE OR REPLACE FUNCTION precio_de_venta_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_clase text;
  v_unidad text;
  v_paso numeric;
  v_clase_grupo text;
  v_grupo_activo boolean;
  v_se_muestra boolean;
  v_ultima timestamptz;
BEGIN
  SELECT p.clase_de_uso, p.unidad_de_venta_id, p.paso_minimo INTO v_clase, v_unidad, v_paso
    FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id
     FOR SHARE;
  IF v_clase IS NULL THEN
    RETURN NEW;  -- la clave foránea rechaza el producto que no existe o es de otra empresa
  END IF;
  IF v_clase NOT IN ('VENDIBLE', 'REVENTA', 'CONJUNTO') THEN
    RAISE EXCEPTION 'solo un producto que se vende tiene precio'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_producto_no_vendible';
  END IF;
  IF NEW.unidad_id IS DISTINCT FROM v_unidad OR NEW.paso_minimo IS DISTINCT FROM v_paso THEN
    RAISE EXCEPTION 'la unidad y el paso del precio son los de la forma de venta del producto'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_forma_de_venta_distinta';
  END IF;
  IF NEW.opcion_id IS NULL THEN
    -- R-18: con variante activa el precio lo da el tamaño; los precios propios del producto quedan como historial inerte.
    IF EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'el producto tiene una variante activa: el precio lo da cada tamaño'
        USING ERRCODE = '23514', CONSTRAINT = 'precio_propio_con_variante';
    END IF;
  ELSE
    SELECT g.clase, g.activo, g.se_muestra_en_carta INTO v_clase_grupo, v_grupo_activo, v_se_muestra
      FROM public.opcion o
      JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.opcion_id AND o.empresa_id = NEW.empresa_id;
    IF v_clase_grupo IS NOT NULL THEN
      IF NOT v_grupo_activo THEN
        RAISE EXCEPTION 'el grupo de la opción no está activo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_grupo_inactivo';
      END IF;
      IF v_clase_grupo = 'INCLUIDA' THEN
        RAISE EXCEPTION 'una opción incluida no lleva precio ni recargo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_incluida_con_recargo';
      END IF;
      IF v_clase_grupo = 'ADICIONAL' THEN
        -- No hay recargo de la empresa en esta tabla (vive en la versión de la opción): solo el propio de una sucursal.
        IF NEW.sucursal_id IS NULL THEN
          RAISE EXCEPTION 'el recargo de la empresa de una opción adicional se cambia en las opciones, no acá'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_recargo_de_empresa_en_precio';
        END IF;
        IF NEW.precio IS NOT NULL AND NOT v_se_muestra THEN
          RAISE EXCEPTION 'una elección que no se muestra en la carta no puede cambiar el precio'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_eleccion_oculta_con_precio';
        END IF;
      END IF;
    END IF;
  END IF;
  -- Estrictamente creciente por (producto, opción, sucursal): el último en confirmarse es el vigente (C7).
  SELECT max(p.vigente_desde) INTO v_ultima
    FROM public.precio_de_venta p
   WHERE p.empresa_id = NEW.empresa_id AND p.producto_id = NEW.producto_id
     AND p.opcion_id IS NOT DISTINCT FROM NEW.opcion_id AND p.sucursal_id IS NOT DISTINCT FROM NEW.sucursal_id;
  IF v_ultima IS NOT NULL AND NEW.vigente_desde <= v_ultima THEN
    RAISE EXCEPTION 'el precio nuevo tiene que regir después del último cargado'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_fuera_de_orden';
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El contenido del combo (versionado, solo inserción; vale la versión de mayor número)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE version_de_conjunto (
  id           uuid NOT NULL DEFAULT uuidv7(),     -- lo manda la app
  empresa_id   uuid NOT NULL,
  producto_id  uuid NOT NULL,
  numero       integer NOT NULL,
  componentes  smallint NOT NULL,                  -- C2: cuántos lugares tiene (posiciones 1..componentes)
  creada_por   uuid NOT NULL,
  creada_en    timestamptz NOT NULL,               -- el `ahora` del contexto
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT version_de_conjunto_pkey PRIMARY KEY (id),
  CONSTRAINT version_de_conjunto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT version_de_conjunto_id_producto_uk UNIQUE (id, producto_id, empresa_id),
  CONSTRAINT version_de_conjunto_numero_uk UNIQUE (empresa_id, producto_id, numero),
  CONSTRAINT version_de_conjunto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT version_de_conjunto_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT version_de_conjunto_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT version_de_conjunto_numero_ck CHECK (numero > 0),
  CONSTRAINT version_de_conjunto_componentes_ck CHECK (componentes BETWEEN 1 AND 20)
);

CREATE TABLE componente_de_conjunto (
  empresa_id          uuid NOT NULL,
  version_id          uuid NOT NULL,
  posicion            smallint NOT NULL,
  tipo                text NOT NULL,
  cantidad            smallint NOT NULL,          -- exacta (dueño, 16/11: «exactamente N»)
  producto_id         uuid,                       -- solo FIJO
  variante_opcion_id  uuid,                       -- solo FIJO, opcional: la medida fija
  seccion_de_carta_id uuid,                       -- solo ELECCION_EN_SECCION
  candidatos          smallint NOT NULL,          -- C2: cuántos platos de lista (0 = toda la sección; siempre 0 en un FIJO)
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT componente_de_conjunto_pkey PRIMARY KEY (empresa_id, version_id, posicion),
  CONSTRAINT componente_de_conjunto_destino_uk UNIQUE (version_id, posicion, empresa_id),
  CONSTRAINT componente_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT componente_version_fkey FOREIGN KEY (version_id, empresa_id) REFERENCES version_de_conjunto (id, empresa_id),
  CONSTRAINT componente_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  -- La medida es una opción DE ESE producto (la clave de 0025 `opcion_id_producto_uk`).
  CONSTRAINT componente_variante_fkey FOREIGN KEY (variante_opcion_id, producto_id, empresa_id) REFERENCES opcion (id, producto_id, empresa_id),
  CONSTRAINT componente_seccion_fkey FOREIGN KEY (seccion_de_carta_id, empresa_id) REFERENCES seccion_de_carta (id, empresa_id),
  CONSTRAINT componente_posicion_ck CHECK (posicion BETWEEN 1 AND 20),
  CONSTRAINT componente_tipo_ck CHECK (tipo IN ('FIJO', 'ELECCION_EN_SECCION')),
  CONSTRAINT componente_cantidad_ck CHECK (cantidad BETWEEN 1 AND 9),
  CONSTRAINT componente_candidatos_ck CHECK (candidatos BETWEEN 0 AND 50),
  CONSTRAINT componente_forma_ck CHECK (
    (tipo = 'FIJO' AND producto_id IS NOT NULL AND seccion_de_carta_id IS NULL AND candidatos = 0)
    OR (tipo = 'ELECCION_EN_SECCION' AND producto_id IS NULL AND variante_opcion_id IS NULL AND seccion_de_carta_id IS NOT NULL))
);

CREATE TABLE candidato_de_componente (
  empresa_id            uuid NOT NULL,
  version_id            uuid NOT NULL,
  posicion              smallint NOT NULL,
  producto_id           uuid NOT NULL,
  orden                 smallint NOT NULL,        -- el orden en que se ofrece (1..candidatos del lugar)
  variante_opcion_id    uuid,                     -- la medida fijada por la promoción (PP-7, 16/11)
  opciones_predefinidas smallint NOT NULL,        -- C2: cuántas opciones predefine
  creado_en             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT candidato_de_componente_pkey PRIMARY KEY (empresa_id, version_id, posicion, producto_id),
  CONSTRAINT candidato_destino_uk UNIQUE (version_id, posicion, producto_id, empresa_id),
  CONSTRAINT candidato_orden_uk UNIQUE (empresa_id, version_id, posicion, orden),
  CONSTRAINT candidato_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT candidato_componente_fkey FOREIGN KEY (version_id, posicion, empresa_id) REFERENCES componente_de_conjunto (version_id, posicion, empresa_id),
  CONSTRAINT candidato_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT candidato_variante_fkey FOREIGN KEY (variante_opcion_id, producto_id, empresa_id) REFERENCES opcion (id, producto_id, empresa_id),
  CONSTRAINT candidato_orden_ck CHECK (orden BETWEEN 1 AND 50),
  CONSTRAINT candidato_opciones_ck CHECK (opciones_predefinidas BETWEEN 0 AND 20)
);

CREATE TABLE opcion_predefinida_de_candidato (
  empresa_id   uuid NOT NULL,
  version_id   uuid NOT NULL,
  posicion     smallint NOT NULL,
  producto_id  uuid NOT NULL,
  grupo_id     uuid NOT NULL,
  opcion_id    uuid NOT NULL,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  -- A lo sumo una por grupo (C4).
  CONSTRAINT opcion_predefinida_pkey PRIMARY KEY (empresa_id, version_id, posicion, producto_id, grupo_id),
  CONSTRAINT opcion_predefinida_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT opcion_predefinida_candidato_fkey FOREIGN KEY (version_id, posicion, producto_id, empresa_id)
    REFERENCES candidato_de_componente (version_id, posicion, producto_id, empresa_id),
  CONSTRAINT opcion_predefinida_opcion_fkey FOREIGN KEY (opcion_id, producto_id, empresa_id) REFERENCES opcion (id, producto_id, empresa_id)
);

-- ---------------------------------------------------------------------------------------------
-- Los sellos de la línea del combo (solo inserción)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE linea_cuenta_conjunto (
  empresa_id   uuid NOT NULL,
  linea_id     uuid NOT NULL,
  producto_id  uuid NOT NULL,                     -- el combo (el mismo de la línea y de la versión)
  version_id   uuid NOT NULL,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT linea_cuenta_conjunto_pkey PRIMARY KEY (empresa_id, linea_id),
  CONSTRAINT linea_cuenta_conjunto_destino_uk UNIQUE (linea_id, version_id, empresa_id),
  CONSTRAINT linea_conjunto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT linea_conjunto_linea_fkey FOREIGN KEY (linea_id, empresa_id) REFERENCES linea_cuenta (id, empresa_id),
  CONSTRAINT linea_conjunto_version_fkey FOREIGN KEY (version_id, producto_id, empresa_id) REFERENCES version_de_conjunto (id, producto_id, empresa_id)
);

CREATE TABLE linea_cuenta_componente (
  empresa_id                    uuid NOT NULL,
  linea_id                      uuid NOT NULL,
  version_id                    uuid NOT NULL,
  posicion                      smallint NOT NULL,
  unidad                        smallint NOT NULL,
  producto_id                   uuid NOT NULL,   -- el elegido (o el fijo)
  descripcion                   text NOT NULL,
  nombre_de_cocina              text,
  variante_opcion_id            uuid,
  variante_version_de_opcion_id uuid,
  variante_nombre               text,
  precio_id                     uuid,            -- el precio de lista congelado (opaco); NULL si el producto no tenía precio (peso 0)
  precio_de_lista               numeric(18,6) NOT NULL,
  moneda                        text NOT NULL DEFAULT 'ARS',
  alicuota                      text NOT NULL,
  opciones                      smallint NOT NULL,   -- C2: cuántas opciones sella esta unidad
  creado_en                     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT linea_cuenta_componente_pkey PRIMARY KEY (empresa_id, linea_id, posicion, unidad),
  CONSTRAINT linea_componente_destino_uk UNIQUE (linea_id, posicion, unidad, empresa_id),
  CONSTRAINT linea_componente_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT linea_componente_conjunto_fkey FOREIGN KEY (linea_id, version_id, empresa_id) REFERENCES linea_cuenta_conjunto (linea_id, version_id, empresa_id),
  CONSTRAINT linea_componente_componente_fkey FOREIGN KEY (version_id, posicion, empresa_id) REFERENCES componente_de_conjunto (version_id, posicion, empresa_id),
  CONSTRAINT linea_componente_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT linea_componente_variante_fkey FOREIGN KEY (variante_opcion_id, producto_id, empresa_id) REFERENCES opcion (id, producto_id, empresa_id),
  CONSTRAINT linea_componente_variante_version_fkey FOREIGN KEY (variante_version_de_opcion_id, empresa_id) REFERENCES version_de_opcion (id, empresa_id),
  CONSTRAINT linea_componente_unidad_ck CHECK (unidad BETWEEN 1 AND 9),
  CONSTRAINT linea_componente_descripcion_ck CHECK (texto_de_catalogo_valido(descripcion, 200)),
  CONSTRAINT linea_componente_nombre_de_cocina_ck CHECK (nombre_de_cocina IS NULL OR texto_de_catalogo_valido(nombre_de_cocina, 80)),
  CONSTRAINT linea_componente_variante_nombre_ck CHECK (variante_nombre IS NULL OR texto_de_catalogo_valido(variante_nombre, 200)),
  CONSTRAINT linea_componente_variante_completa_ck CHECK (
    (variante_opcion_id IS NULL) = (variante_nombre IS NULL) AND (variante_opcion_id IS NULL) = (variante_version_de_opcion_id IS NULL)),
  CONSTRAINT linea_componente_precio_ck CHECK (precio_de_lista >= 0 AND precio_de_lista < 1000000000),
  CONSTRAINT linea_componente_sin_precio_ck CHECK (precio_id IS NOT NULL OR precio_de_lista = 0),
  CONSTRAINT linea_componente_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT linea_componente_alicuota_ck CHECK (alicuota IN ('0', '2.5', '5', '10.5', '21', '27')),
  CONSTRAINT linea_componente_opciones_ck CHECK (opciones BETWEEN 0 AND 100)
);

CREATE TABLE componente_de_linea_opcion (
  empresa_id           uuid NOT NULL,
  linea_id             uuid NOT NULL,
  posicion             smallint NOT NULL,
  unidad               smallint NOT NULL,
  orden                smallint NOT NULL,
  opcion_id            uuid NOT NULL,
  version_de_opcion_id uuid NOT NULL,
  grupo_id             uuid NOT NULL,
  nombre_de_grupo      text NOT NULL,
  nombre               text NOT NULL,
  clase                text NOT NULL,
  creado_en            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT componente_de_linea_opcion_pkey PRIMARY KEY (empresa_id, linea_id, posicion, unidad, orden),
  CONSTRAINT componente_de_linea_opcion_uk UNIQUE (empresa_id, linea_id, posicion, unidad, opcion_id),
  CONSTRAINT componente_opcion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT componente_opcion_componente_fkey FOREIGN KEY (linea_id, posicion, unidad, empresa_id)
    REFERENCES linea_cuenta_componente (linea_id, posicion, unidad, empresa_id),
  CONSTRAINT componente_opcion_version_fkey FOREIGN KEY (version_de_opcion_id, empresa_id) REFERENCES version_de_opcion (id, empresa_id),
  CONSTRAINT componente_opcion_orden_ck CHECK (orden BETWEEN 1 AND 100),
  CONSTRAINT componente_opcion_grupo_ck CHECK (texto_de_catalogo_valido(nombre_de_grupo, 200)),
  CONSTRAINT componente_opcion_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 200)),
  -- PP-3 (B, confirmada por el dueño el 16/11): sin recargos dentro del combo.
  CONSTRAINT componente_opcion_clase_ck CHECK (clase = 'INCLUIDA')
);

-- ---------------------------------------------------------------------------------------------
-- Disparadores del contenido
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION conjunto_version_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_clase text;
  v_anterior integer;
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la versión del combo la crea la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_version_persona_del_contexto';
  END IF;
  -- FOR UPDATE: dos guardados del mismo combo se ordenan acá aunque el caso de uso se olvide de bloquearlo.
  SELECT p.clase_de_uso INTO v_clase FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id FOR UPDATE;
  IF v_clase IS DISTINCT FROM 'CONJUNTO' THEN
    RAISE EXCEPTION 'solo un combo tiene contenido de combo'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_incoherente';
  END IF;
  SELECT coalesce(max(v.numero), 0) INTO v_anterior
    FROM public.version_de_conjunto v WHERE v.empresa_id = NEW.empresa_id AND v.producto_id = NEW.producto_id;
  IF NEW.numero <> v_anterior + 1 THEN
    RAISE EXCEPTION 'el número de versión del combo es el siguiente al último'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_version_fuera_de_orden';
  END IF;
  RETURN NEW;
END
$$;

-- C3: el lugar fijo es un producto que se vende (nunca otro combo) y su medida es de su grupo VARIANTE.
CREATE FUNCTION conjunto_componente_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_clase text;
BEGIN
  IF NEW.tipo = 'FIJO' THEN
    SELECT p.clase_de_uso INTO v_clase FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
    IF v_clase = 'CONJUNTO' THEN
      RAISE EXCEPTION 'un combo no lleva otro combo'
        USING ERRCODE = '23514', CONSTRAINT = 'conjunto_dentro_de_conjunto';
    END IF;
    IF v_clase IS NOT NULL AND v_clase NOT IN ('VENDIBLE', 'REVENTA') THEN
      RAISE EXCEPTION 'el lugar fijo de un combo es un producto que se vende'
        USING ERRCODE = '23514', CONSTRAINT = 'componente_incoherente';
    END IF;
    IF NEW.variante_opcion_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
       WHERE o.id = NEW.variante_opcion_id AND o.empresa_id = NEW.empresa_id AND g.clase = 'VARIANTE'
    ) THEN
      RAISE EXCEPTION 'la medida fija es una opción de la variante del producto'
        USING ERRCODE = '23514', CONSTRAINT = 'componente_incoherente';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- C4: el plato de lista es de un lugar a elegir, de su sección, se vende, y con variante activa lleva su medida.
CREATE FUNCTION conjunto_candidato_validar_alta() RETURNS trigger LANGUAGE plpgsql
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
    IF EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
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

-- C4: la opción predefinida es de un grupo INCLUIDA del plato, y `grupo_id` es su grupo.
CREATE FUNCTION conjunto_opcion_predefinida_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.opcion_id AND o.empresa_id = NEW.empresa_id AND o.grupo_id = NEW.grupo_id AND g.clase = 'INCLUIDA'
  ) THEN
    RAISE EXCEPTION 'la opción predefinida es de un grupo incluido del plato'
      USING ERRCODE = '23514', CONSTRAINT = 'opcion_predefinida_incoherente';
  END IF;
  RETURN NEW;
END
$$;

-- C2 (diferido al COMMIT): la versión tiene EXACTAMENTE lo que declara, con posiciones y órdenes 1..n.
CREATE FUNCTION conjunto_version_cuadra() RETURNS trigger LANGUAGE plpgsql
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
                                                      AND o.producto_id = k.producto_id AND o.empresa_id = k.empresa_id)) THEN
    RAISE EXCEPTION 'el contenido de una versión del combo es exactamente el que declara y no se completa después'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_version_incompleta';
  END IF;
  RETURN NULL;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- Disparadores de los sellos de la línea
-- ---------------------------------------------------------------------------------------------
-- C5: la unidad cabe en la cantidad del lugar; el fijo es el fijo con su medida; con lista, el elegido es de la lista con su medida; la versión de la medida es de esa opción.
CREATE FUNCTION linea_componente_validar_alta() RETURNS trigger LANGUAGE plpgsql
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
              AND k.producto_id = NEW.producto_id AND k.variante_opcion_id IS NOT DISTINCT FROM NEW.variante_opcion_id))
     OR (NEW.variante_version_de_opcion_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM public.version_de_opcion v
            WHERE v.id = NEW.variante_version_de_opcion_id AND v.empresa_id = NEW.empresa_id AND v.opcion_id = NEW.variante_opcion_id)) THEN
    RAISE EXCEPTION 'la unidad sellada no corresponde al contenido del combo vendido'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  RETURN NEW;
END
$$;

-- C5: la opción sellada es INCLUIDA, es del producto de la unidad y su versión es de esa opción.
CREATE FUNCTION componente_de_linea_opcion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.linea_cuenta_componente u
      JOIN public.opcion o ON o.id = NEW.opcion_id AND o.empresa_id = u.empresa_id AND o.producto_id = u.producto_id AND o.grupo_id = NEW.grupo_id
      JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id AND g.clase = 'INCLUIDA'
      JOIN public.version_de_opcion v ON v.id = NEW.version_de_opcion_id AND v.empresa_id = o.empresa_id AND v.opcion_id = o.id
     WHERE u.linea_id = NEW.linea_id AND u.posicion = NEW.posicion AND u.unidad = NEW.unidad AND u.empresa_id = NEW.empresa_id
  ) THEN
    RAISE EXCEPTION 'la opción sellada es una opción incluida del producto de esa unidad, con su versión'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  RETURN NEW;
END
$$;

-- C5, C6 y C7 (diferido al COMMIT): una línea de un producto CONJUNTO tiene cantidad 1 y sus sellos completos (una unidad por (lugar, unidad) de la versión y las
-- opciones que cada una declara); todas sus unidades tienen la alícuota de la línea; y si es una copia del salón, sus sellos son los de la origen.
CREATE FUNCTION linea_de_conjunto_cuadra() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_linea uuid;
  v_l public.linea_cuenta%ROWTYPE;
  v_version uuid;
  v_origen uuid;
BEGIN
  -- Con IF y no con CASE (ver `conjunto_version_cuadra`).
  IF TG_TABLE_NAME = 'linea_cuenta' THEN
    v_linea := NEW.id;
  ELSE
    v_linea := NEW.linea_id;
  END IF;
  SELECT * INTO v_l FROM public.linea_cuenta l WHERE l.id = v_linea AND l.empresa_id = NEW.empresa_id;
  IF NOT EXISTS (SELECT 1 FROM public.producto p WHERE p.id = v_l.producto_id AND p.empresa_id = v_l.empresa_id AND p.clase_de_uso = 'CONJUNTO') THEN
    IF TG_TABLE_NAME = 'linea_cuenta' THEN
      RETURN NULL;  -- una línea común: nada que mirar (el camino de siempre)
    END IF;
    RAISE EXCEPTION 'solo la línea de un combo lleva sellos de combo'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  SELECT c.version_id INTO v_version FROM public.linea_cuenta_conjunto c
   WHERE c.linea_id = v_linea AND c.empresa_id = v_l.empresa_id AND c.producto_id = v_l.producto_id;
  IF v_version IS NULL OR v_l.cantidad <> 1
     -- Una unidad por (lugar, unidad) de la versión: con la PK y `unidad <= cantidad`, alcanza con contar.
     OR (SELECT count(*) FROM public.linea_cuenta_componente u WHERE u.linea_id = v_linea AND u.empresa_id = v_l.empresa_id)
        <> (SELECT coalesce(sum(c.cantidad), 0) FROM public.componente_de_conjunto c WHERE c.version_id = v_version AND c.empresa_id = v_l.empresa_id)
     OR EXISTS (SELECT 1 FROM public.linea_cuenta_componente u
                 WHERE u.linea_id = v_linea AND u.empresa_id = v_l.empresa_id
                   AND (u.version_id <> v_version
                        OR u.alicuota <> v_l.alicuota   -- C6: restricción B (DEC-VEN-110)
                        OR u.opciones <> (SELECT count(*) FROM public.componente_de_linea_opcion o
                                           WHERE o.linea_id = u.linea_id AND o.posicion = u.posicion AND o.unidad = u.unidad AND o.empresa_id = u.empresa_id))) THEN
    RAISE EXCEPTION 'la línea de un combo es una unidad con todos sus sellos y una sola alícuota'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incompleta';
  END IF;
  -- C7: la copia lleva los sellos de la origen.
  SELECT c.linea_origen_id INTO v_origen FROM public.linea_copiada c WHERE c.linea_nueva_id = v_linea AND c.empresa_id = v_l.empresa_id;
  IF v_origen IS NOT NULL AND (
       v_version IS DISTINCT FROM (SELECT c.version_id FROM public.linea_cuenta_conjunto c WHERE c.linea_id = v_origen AND c.empresa_id = v_l.empresa_id)
       -- Las dos líneas tienen la misma versión, así que la misma cantidad de unidades: alcanza con que la copia no tenga nada que la origen no tenga.
       OR EXISTS (
         SELECT u.posicion, u.unidad, u.producto_id, u.descripcion, u.nombre_de_cocina, u.variante_opcion_id, u.variante_version_de_opcion_id, u.variante_nombre,
                u.precio_id, u.precio_de_lista, u.moneda, u.alicuota, u.opciones
           FROM public.linea_cuenta_componente u WHERE u.linea_id = v_linea AND u.empresa_id = v_l.empresa_id
         EXCEPT
         SELECT u.posicion, u.unidad, u.producto_id, u.descripcion, u.nombre_de_cocina, u.variante_opcion_id, u.variante_version_de_opcion_id, u.variante_nombre,
                u.precio_id, u.precio_de_lista, u.moneda, u.alicuota, u.opciones
           FROM public.linea_cuenta_componente u WHERE u.linea_id = v_origen AND u.empresa_id = v_l.empresa_id)
       -- Cada unidad declara cuántas opciones sella y la de la copia es igual a la de la origen: misma cantidad, así que alcanza con un sentido.
       OR EXISTS (
         SELECT o.posicion, o.unidad, o.orden, o.opcion_id, o.version_de_opcion_id, o.grupo_id, o.nombre_de_grupo, o.nombre, o.clase
           FROM public.componente_de_linea_opcion o WHERE o.linea_id = v_linea AND o.empresa_id = v_l.empresa_id
         EXCEPT
         SELECT o.posicion, o.unidad, o.orden, o.opcion_id, o.version_de_opcion_id, o.grupo_id, o.nombre_de_grupo, o.nombre, o.clase
           FROM public.componente_de_linea_opcion o WHERE o.linea_id = v_origen AND o.empresa_id = v_l.empresa_id)) THEN
    RAISE EXCEPTION 'la copia de una línea de combo conserva los sellos de la origen'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_copia_distinta';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER conjunto_version_alta BEFORE INSERT ON version_de_conjunto FOR EACH ROW EXECUTE FUNCTION conjunto_version_validar_alta();
CREATE TRIGGER conjunto_componente_alta BEFORE INSERT ON componente_de_conjunto FOR EACH ROW EXECUTE FUNCTION conjunto_componente_validar_alta();
CREATE TRIGGER conjunto_candidato_alta BEFORE INSERT ON candidato_de_componente FOR EACH ROW EXECUTE FUNCTION conjunto_candidato_validar_alta();
CREATE TRIGGER conjunto_opcion_predefinida_alta BEFORE INSERT ON opcion_predefinida_de_candidato
  FOR EACH ROW EXECUTE FUNCTION conjunto_opcion_predefinida_validar_alta();
CREATE TRIGGER linea_componente_alta BEFORE INSERT ON linea_cuenta_componente FOR EACH ROW EXECUTE FUNCTION linea_componente_validar_alta();
CREATE TRIGGER componente_de_linea_opcion_alta BEFORE INSERT ON componente_de_linea_opcion
  FOR EACH ROW EXECUTE FUNCTION componente_de_linea_opcion_validar_alta();

CREATE CONSTRAINT TRIGGER conjunto_version_cuadra_version AFTER INSERT ON version_de_conjunto
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conjunto_version_cuadra();
CREATE CONSTRAINT TRIGGER conjunto_version_cuadra_componente AFTER INSERT ON componente_de_conjunto
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conjunto_version_cuadra();
CREATE CONSTRAINT TRIGGER conjunto_version_cuadra_candidato AFTER INSERT ON candidato_de_componente
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conjunto_version_cuadra();
CREATE CONSTRAINT TRIGGER conjunto_version_cuadra_opcion AFTER INSERT ON opcion_predefinida_de_candidato
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conjunto_version_cuadra();

-- El único disparador nuevo sobre una tabla existente: no reemplaza ninguno y en una línea común solo mira la clase del producto.
CREATE CONSTRAINT TRIGGER linea_de_conjunto_cuadra_linea AFTER INSERT ON linea_cuenta
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION linea_de_conjunto_cuadra();
CREATE CONSTRAINT TRIGGER linea_de_conjunto_cuadra_conjunto AFTER INSERT ON linea_cuenta_conjunto
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION linea_de_conjunto_cuadra();
CREATE CONSTRAINT TRIGGER linea_de_conjunto_cuadra_componente AFTER INSERT ON linea_cuenta_componente
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION linea_de_conjunto_cuadra();
CREATE CONSTRAINT TRIGGER linea_de_conjunto_cuadra_opcion AFTER INSERT ON componente_de_linea_opcion
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION linea_de_conjunto_cuadra();

-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER version_de_conjunto_solo_insercion BEFORE UPDATE OR DELETE ON version_de_conjunto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER version_de_conjunto_sin_truncate BEFORE TRUNCATE ON version_de_conjunto FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER componente_de_conjunto_solo_insercion BEFORE UPDATE OR DELETE ON componente_de_conjunto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER componente_de_conjunto_sin_truncate BEFORE TRUNCATE ON componente_de_conjunto FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER candidato_de_componente_solo_insercion BEFORE UPDATE OR DELETE ON candidato_de_componente FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER candidato_de_componente_sin_truncate BEFORE TRUNCATE ON candidato_de_componente FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER opcion_predefinida_solo_insercion BEFORE UPDATE OR DELETE ON opcion_predefinida_de_candidato FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER opcion_predefinida_sin_truncate BEFORE TRUNCATE ON opcion_predefinida_de_candidato FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER linea_cuenta_conjunto_solo_insercion BEFORE UPDATE OR DELETE ON linea_cuenta_conjunto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER linea_cuenta_conjunto_sin_truncate BEFORE TRUNCATE ON linea_cuenta_conjunto FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER linea_cuenta_componente_solo_insercion BEFORE UPDATE OR DELETE ON linea_cuenta_componente FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER linea_cuenta_componente_sin_truncate BEFORE TRUNCATE ON linea_cuenta_componente FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER componente_de_linea_opcion_solo_insercion BEFORE UPDATE OR DELETE ON componente_de_linea_opcion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER componente_de_linea_opcion_sin_truncate BEFORE TRUNCATE ON componente_de_linea_opcion FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON version_de_conjunto, componente_de_conjunto, candidato_de_componente, opcion_predefinida_de_candidato,
  linea_cuenta_conjunto, linea_cuenta_componente, componente_de_linea_opcion FROM PUBLIC;
GRANT SELECT ON version_de_conjunto, componente_de_conjunto, candidato_de_componente, opcion_predefinida_de_candidato,
  linea_cuenta_conjunto, linea_cuenta_componente, componente_de_linea_opcion TO pedernal_app;
GRANT INSERT (id, empresa_id, producto_id, numero, componentes, creada_por, creada_en) ON version_de_conjunto TO pedernal_app;
GRANT INSERT (empresa_id, version_id, posicion, tipo, cantidad, producto_id, variante_opcion_id, seccion_de_carta_id, candidatos)
  ON componente_de_conjunto TO pedernal_app;
GRANT INSERT (empresa_id, version_id, posicion, producto_id, orden, variante_opcion_id, opciones_predefinidas) ON candidato_de_componente TO pedernal_app;
GRANT INSERT (empresa_id, version_id, posicion, producto_id, grupo_id, opcion_id) ON opcion_predefinida_de_candidato TO pedernal_app;
GRANT INSERT (empresa_id, linea_id, producto_id, version_id) ON linea_cuenta_conjunto TO pedernal_app;
GRANT INSERT (empresa_id, linea_id, version_id, posicion, unidad, producto_id, descripcion, nombre_de_cocina, variante_opcion_id,
  variante_version_de_opcion_id, variante_nombre, precio_id, precio_de_lista, moneda, alicuota, opciones) ON linea_cuenta_componente TO pedernal_app;
GRANT INSERT (empresa_id, linea_id, posicion, unidad, orden, opcion_id, version_de_opcion_id, grupo_id, nombre_de_grupo, nombre, clase)
  ON componente_de_linea_opcion TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando (SELECT e INSERT: no hay otros)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE version_de_conjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE version_de_conjunto FORCE ROW LEVEL SECURITY;
ALTER TABLE componente_de_conjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE componente_de_conjunto FORCE ROW LEVEL SECURITY;
ALTER TABLE candidato_de_componente ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidato_de_componente FORCE ROW LEVEL SECURITY;
ALTER TABLE opcion_predefinida_de_candidato ENABLE ROW LEVEL SECURITY;
ALTER TABLE opcion_predefinida_de_candidato FORCE ROW LEVEL SECURITY;
ALTER TABLE linea_cuenta_conjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE linea_cuenta_conjunto FORCE ROW LEVEL SECURITY;
ALTER TABLE linea_cuenta_componente ENABLE ROW LEVEL SECURITY;
ALTER TABLE linea_cuenta_componente FORCE ROW LEVEL SECURITY;
ALTER TABLE componente_de_linea_opcion ENABLE ROW LEVEL SECURITY;
ALTER TABLE componente_de_linea_opcion FORCE ROW LEVEL SECURITY;

CREATE POLICY version_de_conjunto_app_leer ON version_de_conjunto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY version_de_conjunto_app_alta ON version_de_conjunto FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND creada_por = (SELECT app_persona_id()));
CREATE POLICY componente_de_conjunto_app_leer ON componente_de_conjunto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY componente_de_conjunto_app_alta ON componente_de_conjunto FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY candidato_de_componente_app_leer ON candidato_de_componente FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY candidato_de_componente_app_alta ON candidato_de_componente FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY opcion_predefinida_app_leer ON opcion_predefinida_de_candidato FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY opcion_predefinida_app_alta ON opcion_predefinida_de_candidato FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY linea_cuenta_conjunto_app_leer ON linea_cuenta_conjunto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY linea_cuenta_conjunto_app_alta ON linea_cuenta_conjunto FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY linea_cuenta_componente_app_leer ON linea_cuenta_componente FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY linea_cuenta_componente_app_alta ON linea_cuenta_componente FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY componente_de_linea_opcion_app_leer ON componente_de_linea_opcion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY componente_de_linea_opcion_app_alta ON componente_de_linea_opcion FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
