-- 0172_figuras_del_salon: las FIGURAS del plano del salón que no son mesas (barra, pared, puerta, columna, cocina y zonas fuera del salón) y las casillas que ocupan (etapa 2 del plano vivo, PR 1).
-- Pedido del dueño (11/12/2026, «por etapas») y decisiones del padre: el permiso para armar el salón es el de editar mesas (`mesas.editar`), las figuras se DESACTIVAN y no se borran, las mesas conservan sus
-- tamaños fijos, y una figura nunca se superpone con otra figura ni con una mesa.
-- Es ADITIVA: dos tablas nuevas, ninguna columna nueva en tablas existentes. Lo único que toca algo existente es UN disparador nuevo sobre `mesa_celda` (el cruce «mesa contra figura»); no cambia ninguna
-- función, columna, restricción ni política existente.
--
-- Reglas de esta migración (las mismas de 0038 y 0168):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0172_revertir_figuras_del_salon.sql`. El ejecutor no la aplica y frena si alguna tabla tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Una figura se desactiva, no se borra. INSERT y UPDATE por columna. RLS activa y FORZADA; una política por comando.
--    Solo la aplicación recibe privilegios (plataforma, grupo, trabajos, público: nada).
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: una figura de otra sucursal o de otra empresa no se puede usar.
--  * La persona que da de alta es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * DEPENDE de 0001, 0005, 0007 y 0038 (sucursal, funciones de contexto y de borrado, mesa y sus casillas); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/salon-figuras-migracion.test.ts`):
--  F1. `figura_de_salon_tipo_ck`: el tipo es una lista CERRADA (BARRA, PARED, PUERTA, COLUMNA, COCINA, FUERA_DEL_SALON); una prueba de espejo la compara con la del dominio. No cambia después del alta
--      (para cambiar de tipo se desactiva y se crea otra).
--  F2. Dentro de la cuadrícula de 14 × 9 SIEMPRE: columna 1 a 14, fila 1 a 9, ancho 1 a 14, alto 1 a 9, y `columna + ancho - 1 <= 14`, `fila + alto - 1 <= 9`. Una columna (el pilar) mide 1 × 1.
--  F3. `figura_celda` guarda una fila por casilla que ocupa la figura (como `mesa_celda`) y su única parcial `figura_celda_ocupada_uk` impide que dos figuras ACTIVAS compartan casilla aunque dos personas
--      guarden a la vez. Al confirmar (diferido), una figura activa ocupa EXACTAMENTE las casillas de su rectángulo y una desactivada ninguna.
--  F4. Figura contra mesa: un disparador en `figura_celda` y otro en `mesa_celda` toman el MISMO bloqueo de transacción por (empresa, sucursal) y miran la otra tabla antes de ocupar una casilla: una
--      figura y una mesa que piden la misma casilla a la vez no pasan las dos (la segunda espera al bloqueo y después ve a la primera, o cae por conflicto de serialización).
--      El bloqueo es el de `plano_clave_de_bloqueo(empresa, sucursal)`, la única fuente de la clave; `guardarElPlano` lo toma al empezar. El bloqueo ORDENA a los que piden la misma casilla; la exclusión final la
--      garantizan SERIALIZABLE (el ejecutor corre así y, ante el conflicto de lectura y escritura, 40001, repite el trabajo completo y la segunda vuelta ve lo que dejó la primera) y los índices únicos. Si algún día corre
--      en READ COMMITTED, el bloqueo sí alcanza solo: cada sentencia toma una foto nueva y ve lo confirmado.
--  F5. `version` para el control optimista (la fija `fijar_version_y_fecha()` en cada cambio); lo que cambia es posición, tamaño y `activa`.

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regclass('public.mesa') IS NULL OR to_regclass('public.mesa_celda') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL THEN
    RAISE EXCEPTION 'las figuras del salón requieren 0001, 0005, 0007 y 0038 aplicadas antes (sucursal, funciones de contexto y de borrado, mesa y sus casillas)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.figura_de_salon') IS NOT NULL OR to_regclass('public.figura_celda') IS NOT NULL THEN
    RAISE EXCEPTION 'las figuras del salón nacen en 0172: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- La figura
-- ---------------------------------------------------------------------------------------------
CREATE TABLE figura_de_salon (
  id             uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  tipo           text NOT NULL,
  columna        smallint NOT NULL,
  fila           smallint NOT NULL,
  ancho          smallint NOT NULL,
  alto           smallint NOT NULL,
  activa         boolean NOT NULL DEFAULT true,
  creada_por     uuid NOT NULL,
  creada_en      timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT figura_de_salon_pkey PRIMARY KEY (id),
  CONSTRAINT figura_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT figura_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT figura_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT figura_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT figura_tipo_ck CHECK (tipo IN ('BARRA', 'PARED', 'PUERTA', 'COLUMNA', 'COCINA', 'FUERA_DEL_SALON')),
  CONSTRAINT figura_columna_ck CHECK (columna BETWEEN 1 AND 14),
  CONSTRAINT figura_fila_ck CHECK (fila BETWEEN 1 AND 9),
  CONSTRAINT figura_ancho_ck CHECK (ancho BETWEEN 1 AND 14),
  CONSTRAINT figura_alto_ck CHECK (alto BETWEEN 1 AND 9),
  CONSTRAINT figura_dentro_del_salon_ck CHECK (columna + ancho - 1 <= 14 AND fila + alto - 1 <= 9),
  CONSTRAINT figura_columna_de_un_casillero_ck CHECK (tipo <> 'COLUMNA' OR (ancho = 1 AND alto = 1))
);
CREATE INDEX figura_por_sucursal_idx ON figura_de_salon (empresa_id, sucursal_id) WHERE activa;

-- ---------------------------------------------------------------------------------------------
-- Las casillas de la figura (F3)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE figura_celda (
  empresa_id   uuid NOT NULL,
  sucursal_id  uuid NOT NULL,
  figura_id    uuid NOT NULL,
  columna      smallint NOT NULL,
  fila         smallint NOT NULL,
  activa       boolean NOT NULL DEFAULT true,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT figura_celda_pkey PRIMARY KEY (empresa_id, figura_id, columna, fila),
  CONSTRAINT figura_celda_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT figura_celda_figura_fkey FOREIGN KEY (figura_id, empresa_id) REFERENCES figura_de_salon (id, empresa_id),
  CONSTRAINT figura_celda_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT figura_celda_columna_ck CHECK (columna BETWEEN 1 AND 14),
  CONSTRAINT figura_celda_fila_ck CHECK (fila BETWEEN 1 AND 9)
);
-- Dos figuras activas no ocupan la misma casilla (F3).
CREATE UNIQUE INDEX figura_celda_ocupada_uk ON figura_celda (empresa_id, sucursal_id, columna, fila) WHERE activa;

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION figura_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la figura la da de alta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_persona_del_contexto';
  END IF;
  IF NOT NEW.activa THEN
    RAISE EXCEPTION 'una figura nace activa'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_nace_activa';
  END IF;
  RETURN NEW;
END
$$;

-- F1 y F5: de la figura cambian solo la posición, el tamaño y `activa`.
CREATE FUNCTION figura_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.creada_en IS DISTINCT FROM OLD.creada_en
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una figura no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- F4: la UNICA fuente de la clave del bloqueo del plano de una sucursal. La toman los dos disparadores de abajo y el caso de uso `guardarElPlano` (al empezar su transacción, vía el repositorio): un guardado completo se
-- serializa entero y dos transacciones piden las casillas siempre bajo el mismo bloqueo. Una prueba falla si algún disparador arma la clave por su cuenta.
CREATE FUNCTION plano_clave_de_bloqueo(p_empresa uuid, p_sucursal uuid) RETURNS bigint LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT pg_catalog.hashtextextended('pedernal.salon.plano:' || p_empresa::text || ':' || p_sucursal::text, 0)
$$;

-- F3 y F4: la casilla es de la sucursal de su figura, solo se activa o se desactiva, y al ocuparla (alta o reactivación) no hay una mesa activa en esa casilla. El bloqueo es el mismo que toma el
-- disparador de `mesa_celda`: dos pedidos de la misma casilla, uno de figura y otro de mesa, se ordenan acá.
CREATE FUNCTION figura_celda_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_sucursal uuid;
BEGIN
  SELECT f.sucursal_id INTO v_sucursal FROM public.figura_de_salon f WHERE f.id = NEW.figura_id AND f.empresa_id = NEW.empresa_id;
  IF v_sucursal IS NULL OR v_sucursal <> NEW.sucursal_id THEN
    RAISE EXCEPTION 'la casilla es de otra sucursal que su figura'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_celda_sucursal_invalida';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.figura_id IS DISTINCT FROM OLD.figura_id OR NEW.columna IS DISTINCT FROM OLD.columna OR NEW.fila IS DISTINCT FROM OLD.fila) THEN
    RAISE EXCEPTION 'una casilla solo se activa o se desactiva'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_celda_inmutable';
  END IF;
  IF NEW.activa THEN
    PERFORM pg_advisory_xact_lock(public.plano_clave_de_bloqueo(NEW.empresa_id, NEW.sucursal_id));
    IF EXISTS (
      SELECT 1 FROM public.mesa_celda m
       WHERE m.empresa_id = NEW.empresa_id AND m.sucursal_id = NEW.sucursal_id AND m.columna = NEW.columna AND m.fila = NEW.fila AND m.activa
    ) THEN
      RAISE EXCEPTION 'la casilla está ocupada por una mesa'
        USING ERRCODE = '23514', CONSTRAINT = 'figura_celda_pisa_mesa';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- F4, el otro lado: una mesa que ocupa (o vuelve a ocupar) una casilla no puede pisar una figura activa. Toma el mismo bloqueo que `figura_celda_validar`.
CREATE FUNCTION mesa_celda_no_pisa_figura() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.activa THEN
    PERFORM pg_advisory_xact_lock(public.plano_clave_de_bloqueo(NEW.empresa_id, NEW.sucursal_id));
    IF EXISTS (
      SELECT 1 FROM public.figura_celda f
       WHERE f.empresa_id = NEW.empresa_id AND f.sucursal_id = NEW.sucursal_id AND f.columna = NEW.columna AND f.fila = NEW.fila AND f.activa
    ) THEN
      RAISE EXCEPTION 'la casilla está ocupada por una figura del salón'
        USING ERRCODE = '23514', CONSTRAINT = 'mesa_celda_pisa_figura';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- F3 (diferido al COMMIT): una figura activa ocupa EXACTAMENTE las casillas de su rectángulo y una desactivada ninguna.
CREATE FUNCTION figura_celdas_cuadran() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_figura uuid;
  v_f public.figura_de_salon%ROWTYPE;
  v_total integer;
  v_dentro integer;
BEGIN
  IF TG_TABLE_NAME = 'figura_de_salon' THEN
    v_figura := NEW.id;
  ELSE
    v_figura := NEW.figura_id;
  END IF;
  SELECT * INTO v_f FROM public.figura_de_salon f WHERE f.id = v_figura AND f.empresa_id = NEW.empresa_id;
  SELECT count(*) INTO v_total FROM public.figura_celda c WHERE c.figura_id = v_figura AND c.empresa_id = NEW.empresa_id AND c.activa;
  SELECT count(*) INTO v_dentro FROM public.figura_celda c
   WHERE c.figura_id = v_figura AND c.empresa_id = NEW.empresa_id AND c.activa
     AND c.columna BETWEEN v_f.columna AND v_f.columna + v_f.ancho - 1 AND c.fila BETWEEN v_f.fila AND v_f.fila + v_f.alto - 1;
  IF (v_f.activa AND (v_total <> v_f.ancho * v_f.alto OR v_dentro <> v_total)) OR (NOT v_f.activa AND v_total > 0) THEN
    RAISE EXCEPTION 'una figura activa ocupa las casillas de su rectángulo y una desactivada ninguna'
      USING ERRCODE = '23514', CONSTRAINT = 'figura_celdas_cuadran';
  END IF;
  RETURN NULL;
END
$$;

-- El orden de los BEFORE de un mismo evento es el alfabético: la validación antes de la versión.
CREATE TRIGGER figura_alta BEFORE INSERT ON figura_de_salon FOR EACH ROW EXECUTE FUNCTION figura_validar_alta();
CREATE TRIGGER figura_cambio BEFORE UPDATE ON figura_de_salon FOR EACH ROW EXECUTE FUNCTION figura_validar_cambio();
CREATE TRIGGER figura_version BEFORE UPDATE ON figura_de_salon FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER figura_sin_borrado BEFORE DELETE ON figura_de_salon FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER figura_sin_truncate BEFORE TRUNCATE ON figura_de_salon FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER figura_celdas_de_la_figura AFTER INSERT OR UPDATE ON figura_de_salon
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION figura_celdas_cuadran();

CREATE TRIGGER figura_celda_alta BEFORE INSERT OR UPDATE ON figura_celda FOR EACH ROW EXECUTE FUNCTION figura_celda_validar();
CREATE TRIGGER figura_celda_sin_borrado BEFORE DELETE ON figura_celda FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER figura_celda_sin_truncate BEFORE TRUNCATE ON figura_celda FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER figura_celdas_de_la_celda AFTER INSERT OR UPDATE ON figura_celda
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION figura_celdas_cuadran();

-- F4: el único cambio sobre una tabla existente, un disparador nuevo (no reemplaza ninguno).
CREATE TRIGGER mesa_celda_no_pisa_figura BEFORE INSERT OR UPDATE OF activa ON mesa_celda FOR EACH ROW EXECUTE FUNCTION mesa_celda_no_pisa_figura();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON figura_de_salon, figura_celda FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plano_clave_de_bloqueo(uuid, uuid) TO pedernal_app;
GRANT SELECT ON figura_de_salon, figura_celda TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, tipo, columna, fila, ancho, alto, creada_en, creada_por) ON figura_de_salon TO pedernal_app;
GRANT UPDATE (columna, fila, ancho, alto, activa) ON figura_de_salon TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, figura_id, columna, fila) ON figura_celda TO pedernal_app;
GRANT UPDATE (activa) ON figura_celda TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE figura_de_salon ENABLE ROW LEVEL SECURITY;
ALTER TABLE figura_de_salon FORCE ROW LEVEL SECURITY;
ALTER TABLE figura_celda ENABLE ROW LEVEL SECURITY;
ALTER TABLE figura_celda FORCE ROW LEVEL SECURITY;

CREATE POLICY figura_app_leer ON figura_de_salon FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY figura_app_alta ON figura_de_salon FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY figura_app_cambiar ON figura_de_salon FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY figura_celda_app_leer ON figura_celda FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY figura_celda_app_alta ON figura_celda FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY figura_celda_app_cambiar ON figura_celda FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
