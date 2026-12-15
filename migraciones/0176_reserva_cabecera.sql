-- 0176_reserva_cabecera: la CABECERA de la reserva («una sola reserva», decidido por el dueño el 12/12/2026): una reserva con UN número y varias habitaciones adentro. Cada habitación sigue siendo
-- una estadía (0173); la cabecera las agrupa. Brief PR-RES motor de armado de camas §5.1 y §6.1.
-- Es ADITIVA sobre 0173: dos tablas nuevas (`reserva` y `contador_de_reserva`) y una columna NULA en `estadia` (`reserva_id`); ninguna fila existente cambia ni se vuelve inválida (una estadía
-- sin reserva sigue siendo válida: las anteriores a esta migración y las que se carguen sueltas).
--
-- Reglas de esta migración (las mismas de 0001 a 0175):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0176_revertir_reserva_cabecera.sql`. El ejecutor no la aplica y frena si hay alguna reserva o
--    alguna estadía con `reserva_id`.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. La cabecera es de SOLO INSERCIÓN (no se edita ni se borra): no tiene estado propio, se deriva de sus estadías.
--    INSERT y UPDATE por columna. RLS activa y FORZADA; una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA.
--  * La persona que da de alta es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * DEPENDE de 0001, 0025 y 0173 (`estadia`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-cabecera-migracion.test.ts`):
--  C1. `reserva.id` lo manda la aplicación y es la clave de idempotencia del alta (como en las demás altas): repetir el mismo pedido con el mismo id no duplica nada.
--  C2. NÚMERO legible por sucursal, SIN HUECOS y sin repetirse: único por (empresa, sucursal, número). El número se toma AL FINAL de la transacción del alta con
--      `UPDATE contador_de_reserva SET ultimo = ultimo + 1`: ese UPDATE toma el candado de la fila de la sucursal hasta el COMMIT, así dos altas de la misma sucursal se hacen una después de la otra y
--      si la transacción se deshace el número no se gasta. La base impone que el contador solo suba de a UNO, que el número de la reserva sea el contador actual y el siguiente al mayor ya usado, y,
--      DIFERIDO AL COMMIT, que el contador sea igual al mayor número usado (no se puede subir el contador sin usar el número, ni usarlo sin subirlo).
--  C3. Una reserva sin estadías no existe: DIFERIDO AL COMMIT, toda reserva tiene al menos una estadía (todo o nada).
--  C4. `estadia.reserva_id` es NULO (estadías sueltas válidas) y se fija SOLO al dar de alta la estadía: nadie recibe UPDATE sobre esa columna. La clave foránea compuesta
--      (reserva, empresa, sucursal) hace que todas las estadías de una reserva sean de la misma sucursal por construcción.
--  C6. ORDEN DE ESCRITURAS del alta (lo cumple el caso de uso; la base lo verifica al COMMIT): bloquear las habitaciones por id ascendente y comprobar disponibilidad -> `INSERT ... ON CONFLICT DO NOTHING` de la
--      fila del contador de la sucursal (la primera vez; dos altas simultáneas la crean una sola vez porque la segunda espera) -> `UPDATE` del contador (toma el número y su candado) -> `INSERT` de la
--      reserva con ese número -> `INSERT` de cada estadía con `reserva_id`. La reserva existe antes que sus estadías porque `reserva_id` se fija solo al insertar.
--  C5. La reserva NO guarda estado, personas ni total: se derivan de sus estadías al leer. No guarda conexión de habitaciones (fuera de alcance de esta migración).

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.estadia') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'la cabecera de reserva requiere 0001, 0025 y 0173 aplicadas antes (sucursal, estadía y funciones de contexto, de borrado y de texto)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.reserva') IS NOT NULL OR to_regclass('public.contador_de_reserva') IS NOT NULL THEN
    RAISE EXCEPTION 'la cabecera de reserva nace en 0176: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El contador de números, uno por sucursal
-- ---------------------------------------------------------------------------------------------
CREATE TABLE contador_de_reserva (
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  ultimo         integer NOT NULL DEFAULT 0,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contador_de_reserva_pkey PRIMARY KEY (empresa_id, sucursal_id),
  CONSTRAINT contador_de_reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT contador_de_reserva_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT contador_de_reserva_ultimo_ck CHECK (ultimo BETWEEN 0 AND 999999999)
);

-- El contador nace en 0 y solo sube de a UNO (nunca baja, nunca salta).
CREATE FUNCTION contador_de_reserva_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ultimo <> 0 THEN
      RAISE EXCEPTION 'el contador de reservas nace en cero'
        USING ERRCODE = '23514', CONSTRAINT = 'contador_de_reserva_nace_en_cero';
    END IF;
  ELSE
    IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
       OR NEW.ultimo <> OLD.ultimo + 1 THEN
      RAISE EXCEPTION 'el contador de reservas solo sube de a uno'
        USING ERRCODE = '23514', CONSTRAINT = 'contador_de_reserva_sube_de_a_uno';
    END IF;
    NEW.actualizado_en := now();
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- La cabecera
-- ---------------------------------------------------------------------------------------------
CREATE TABLE reserva (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  numero          integer NOT NULL,
  nota            text,
  creada_por      uuid NOT NULL,
  dada_de_alta_en timestamptz NOT NULL,                       -- el `ahora` de la aplicación, no now()
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reserva_pkey PRIMARY KEY (id),
  CONSTRAINT reserva_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT reserva_numero_uk UNIQUE (empresa_id, sucursal_id, numero),
  CONSTRAINT reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT reserva_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT reserva_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT reserva_numero_ck CHECK (numero BETWEEN 1 AND 999999999),
  CONSTRAINT reserva_nota_ck CHECK (nota IS NULL OR texto_de_catalogo_valido(nota, 500))
);

-- El alta: la persona es la del contexto y el número es el contador de la sucursal (ya subido en esta transacción) y el siguiente al mayor ya usado.
CREATE FUNCTION reserva_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ultimo integer;
  v_mayor integer;
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la reserva la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'reserva_persona_del_contexto';
  END IF;
  SELECT c.ultimo INTO v_ultimo FROM public.contador_de_reserva c WHERE c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id;
  SELECT COALESCE(max(r.numero), 0) INTO v_mayor FROM public.reserva r WHERE r.empresa_id = NEW.empresa_id AND r.sucursal_id = NEW.sucursal_id;
  IF v_ultimo IS NULL OR NEW.numero <> v_ultimo OR NEW.numero <> v_mayor + 1 THEN
    RAISE EXCEPTION 'el número de la reserva es el contador de la sucursal y el siguiente al último usado'
      USING ERRCODE = '23514', CONSTRAINT = 'reserva_numero_correlativo';
  END IF;
  RETURN NEW;
END
$$;

-- DIFERIDO AL COMMIT: el contador de la sucursal es igual al mayor número usado (ni se sube sin usar el número, ni se usa sin subirlo).
CREATE FUNCTION reserva_verificar_contador() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ultimo integer;
  v_mayor integer;
BEGIN
  SELECT c.ultimo INTO v_ultimo FROM public.contador_de_reserva c WHERE c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id;
  SELECT COALESCE(max(r.numero), 0) INTO v_mayor FROM public.reserva r WHERE r.empresa_id = NEW.empresa_id AND r.sucursal_id = NEW.sucursal_id;
  IF v_ultimo IS DISTINCT FROM v_mayor THEN
    RAISE EXCEPTION 'el contador de reservas coincide con el mayor número usado'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

-- DIFERIDO AL COMMIT: toda reserva tiene al menos una estadía.
CREATE FUNCTION reserva_verificar_estadias() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.estadia e WHERE e.reserva_id = NEW.id AND e.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'una reserva tiene al menos una habitación'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- La estadía lleva la reserva (NULA: una estadía suelta sigue siendo válida)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE estadia ADD COLUMN reserva_id uuid;
ALTER TABLE estadia
  ADD CONSTRAINT estadia_reserva_fkey FOREIGN KEY (reserva_id, empresa_id, sucursal_id) REFERENCES reserva (id, empresa_id, sucursal_id);
CREATE INDEX estadia_reserva_idx ON estadia (empresa_id, reserva_id) WHERE reserva_id IS NOT NULL;

CREATE TRIGGER contador_de_reserva_validar BEFORE INSERT OR UPDATE ON contador_de_reserva FOR EACH ROW EXECUTE FUNCTION contador_de_reserva_validar();
CREATE TRIGGER contador_de_reserva_sin_borrado BEFORE DELETE ON contador_de_reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER contador_de_reserva_sin_truncate BEFORE TRUNCATE ON contador_de_reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER reserva_alta BEFORE INSERT ON reserva FOR EACH ROW EXECUTE FUNCTION reserva_validar_alta();
CREATE TRIGGER reserva_solo_insercion BEFORE UPDATE ON reserva FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER reserva_sin_borrado BEFORE DELETE ON reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER reserva_sin_truncate BEFORE TRUNCATE ON reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE CONSTRAINT TRIGGER reserva_contador_al_dia AFTER INSERT ON reserva
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reserva_verificar_contador();
CREATE CONSTRAINT TRIGGER contador_de_reserva_al_dia AFTER UPDATE ON contador_de_reserva
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reserva_verificar_contador();
CREATE CONSTRAINT TRIGGER reserva_con_estadias AFTER INSERT ON reserva
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reserva_verificar_estadias();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON reserva, contador_de_reserva FROM PUBLIC;
GRANT SELECT ON reserva, contador_de_reserva TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, numero, nota, creada_por, dada_de_alta_en) ON reserva TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, ultimo) ON contador_de_reserva TO pedernal_app;
GRANT UPDATE (ultimo) ON contador_de_reserva TO pedernal_app;
GRANT INSERT (reserva_id) ON estadia TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- Aislamiento: RLS activa y forzada, una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserva FORCE ROW LEVEL SECURITY;
ALTER TABLE contador_de_reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE contador_de_reserva FORCE ROW LEVEL SECURITY;

CREATE POLICY reserva_app_leer ON reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY reserva_app_alta ON reserva FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY contador_de_reserva_app_leer ON contador_de_reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY contador_de_reserva_app_alta ON contador_de_reserva FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY contador_de_reserva_app_cambiar ON contador_de_reserva FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
