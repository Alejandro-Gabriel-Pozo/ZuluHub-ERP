-- 0315_deshacer_de_estadia: deshacer la entrada, la salida, el «no vino» o la cancelación de una estadía (acta A-112 punto 5). Deshacer NO borra: es un registro NUEVO con quién, cuándo y qué
-- se deshizo. ADITIVA: una tabla nueva y un disparador nuevo; ninguna fila existente cambia.
--
--  * La vuelta atrás de un estado (EN_CASA→CONFIRMADA, FINALIZADA→EN_CASA, CANCELADA|NO_SHOW→CONFIRMADA) solo existe con su registro: la frena la base, no solo el caso de uso.
--  * Lo que se restaura al deshacer una salida (salida prevista y habitación) lo valida la base contra las noches que la estadía tenía al salir: no lo decide la aplicación.
--  * No se deshace: una estadía anonimizada, con la cuenta cerrada o con una resolución de seña vigente (antes se anula).
--  * Una acción se deshace una sola vez. `id` lo manda la pantalla (idempotencia).
--  * `estadia_cambio` (la función de 0178) NO se toca: se le saca del camino solo la vuelta atrás, que valida `estadia_validar_deshacer`.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE. Ninguna función SECURITY DEFINER; `search_path` fijo.
--  * Reversión: `migraciones/reversiones/0315_revertir_deshacer_de_estadia.sql`. FRENA (55000) si hay registros.

-- Primera sentencia: la estadía se toma antes de cambiarle los disparadores y colgarle la tabla nueva, para no cruzarse con el tráfico.
LOCK TABLE public.estadia IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF to_regclass('public.estadia') IS NULL OR to_regclass('public.folio') IS NULL OR to_regclass('public.resolucion_de_sena') IS NULL
     OR to_regprocedure('public.estadia_validar_cambio()') IS NULL THEN
    RAISE EXCEPTION '0315 requiere 0173, 0214 y 0312 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.deshacer_de_estadia') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0315 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE deshacer_de_estadia (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL,
  sucursal_id         uuid NOT NULL,
  estadia_id          uuid NOT NULL,
  accion              text NOT NULL,
  accion_hecha_por    uuid NOT NULL,          -- lo que se deshace: quién lo había hecho y cuándo (la estadía ya no lo guarda)
  accion_hecha_en     timestamptz NOT NULL,
  motivo_anterior     text,                   -- el motivo de la cancelación que se deshace
  salida_anterior     date,                   -- solo SALIDA: la salida prevista y la habitación a las que se vuelve
  recurso_anterior    uuid,
  motivo              text,                   -- por qué se deshace (lo exige la aplicación cuando deshace gerencia)
  huella              text NOT NULL,
  hecho_por           uuid NOT NULL,
  hecho_en            timestamptz NOT NULL,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deshacer_de_estadia_pkey PRIMARY KEY (id),
  CONSTRAINT deshacer_de_estadia_una_uk UNIQUE (empresa_id, estadia_id, accion, accion_hecha_en),
  CONSTRAINT deshacer_de_estadia_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT deshacer_de_estadia_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT deshacer_de_estadia_recurso_fkey FOREIGN KEY (recurso_anterior, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT deshacer_de_estadia_accion_hecha_por_fkey FOREIGN KEY (accion_hecha_por) REFERENCES persona (id),
  CONSTRAINT deshacer_de_estadia_hecho_por_fkey FOREIGN KEY (hecho_por) REFERENCES persona (id),
  CONSTRAINT deshacer_de_estadia_accion_ck CHECK (accion IN ('ENTRADA', 'SALIDA', 'NO_SHOW', 'CANCELACION')),
  CONSTRAINT deshacer_de_estadia_salida_ck CHECK ((accion = 'SALIDA') = (salida_anterior IS NOT NULL) AND (accion = 'SALIDA') = (recurso_anterior IS NOT NULL)),
  CONSTRAINT deshacer_de_estadia_motivo_anterior_ck CHECK ((accion = 'CANCELACION') = (motivo_anterior IS NOT NULL)),
  CONSTRAINT deshacer_de_estadia_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 200)),
  CONSTRAINT deshacer_de_estadia_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX deshacer_de_estadia_estadia_idx ON deshacer_de_estadia (empresa_id, estadia_id);

CREATE FUNCTION deshacer_de_estadia_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  e public.estadia%ROWTYPE;
  v_salida date;
  v_recurso uuid;
BEGIN
  IF NEW.hecho_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'deshace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_persona';
  END IF;
  SELECT * INTO e FROM public.estadia x WHERE x.id = NEW.estadia_id AND x.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT FOUND OR NOT COALESCE(CASE NEW.accion
    WHEN 'ENTRADA'     THEN e.estado = 'EN_CASA'    AND e.entrada_registrada_por = NEW.accion_hecha_por AND e.entrada_registrada_en = NEW.accion_hecha_en
    WHEN 'SALIDA'      THEN e.estado = 'FINALIZADA' AND e.salida_registrada_por = NEW.accion_hecha_por AND e.salida_registrada_en = NEW.accion_hecha_en
    WHEN 'NO_SHOW'     THEN e.estado = 'NO_SHOW'    AND e.no_show_por = NEW.accion_hecha_por AND e.no_show_en = NEW.accion_hecha_en
    WHEN 'CANCELACION' THEN e.estado = 'CANCELADA'  AND e.cancelada_por = NEW.accion_hecha_por AND e.cancelada_en = NEW.accion_hecha_en
      AND e.motivo_de_cancelacion = NEW.motivo_anterior
  END, false) THEN
    RAISE EXCEPTION 'se deshace lo último que se hizo con la estadía' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_estado';
  END IF;
  IF e.anonimizada_en IS NOT NULL THEN
    RAISE EXCEPTION 'una estadía anonimizada no se deshace' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_anonimizada';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.vinculo_folio_estadia v JOIN public.folio f ON f.id = v.folio_id AND f.empresa_id = v.empresa_id
     WHERE v.empresa_id = NEW.empresa_id AND v.estadia_id = NEW.estadia_id AND f.estado = 'CERRADO'
  ) THEN
    RAISE EXCEPTION 'con la cuenta cerrada no se deshace' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_cuenta_cerrada';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.resolucion_de_sena r
     WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id
       AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = r.empresa_id AND x.resolucion_id = r.id)
  ) THEN
    RAISE EXCEPTION 'antes se anula lo que se hizo con la seña' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_sena_resuelta';
  END IF;
  IF NEW.accion = 'SALIDA' THEN
    -- Las noches que tenía al salir: las que siguen y las que la salida liberó. La última fija la salida y la habitación.
    SELECT upper(o.noches), o.recurso_id INTO v_salida, v_recurso FROM public.ocupacion_de_agenda o
     WHERE o.empresa_id = NEW.empresa_id AND o.estadia_id = NEW.estadia_id
       AND (o.vigente OR (o.liberada_en = NEW.accion_hecha_en AND o.motivo_de_liberacion = 'SALIDA_ANTICIPADA'))
     ORDER BY upper(o.noches) DESC, o.vigente LIMIT 1;
    IF v_salida IS DISTINCT FROM NEW.salida_anterior OR v_recurso IS DISTINCT FROM NEW.recurso_anterior THEN
      RAISE EXCEPTION 'al deshacer una salida se vuelve a la salida y a la habitación que tenía' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_salida';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- La vuelta atrás de un estado: solo con su registro, y solo cambia lo suyo.
CREATE FUNCTION estadia_validar_deshacer() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  d public.deshacer_de_estadia%ROWTYPE;
  v_libres text[];
BEGIN
  SELECT * INTO d FROM public.deshacer_de_estadia x
   WHERE x.empresa_id = OLD.empresa_id AND x.estadia_id = OLD.id AND x.hecho_por = public.app_persona_id()
     AND (x.accion, x.accion_hecha_en) = (
       CASE OLD.estado WHEN 'EN_CASA' THEN 'ENTRADA' WHEN 'FINALIZADA' THEN 'SALIDA' WHEN 'NO_SHOW' THEN 'NO_SHOW' ELSE 'CANCELACION' END,
       CASE OLD.estado WHEN 'EN_CASA' THEN OLD.entrada_registrada_en WHEN 'FINALIZADA' THEN OLD.salida_registrada_en WHEN 'NO_SHOW' THEN OLD.no_show_en ELSE OLD.cancelada_en END);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'un estado solo vuelve atrás con su registro de deshacer' USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion';
  END IF;
  v_libres := CASE d.accion
    WHEN 'ENTRADA' THEN ARRAY['estado', 'entrada_registrada_por', 'entrada_registrada_en']
    WHEN 'SALIDA' THEN ARRAY['estado', 'salida_registrada_por', 'salida_registrada_en', 'salida', 'recurso_id']
    WHEN 'NO_SHOW' THEN ARRAY['estado', 'no_show_por', 'no_show_en']
    ELSE ARRAY['estado', 'cancelada_por', 'cancelada_en', 'motivo_de_cancelacion']
  END;
  IF (to_jsonb(NEW) - v_libres - 'version' - 'actualizado_en') IS DISTINCT FROM (to_jsonb(OLD) - v_libres - 'version' - 'actualizado_en')
     OR (d.accion = 'SALIDA' AND (NEW.salida IS DISTINCT FROM d.salida_anterior OR NEW.recurso_id IS DISTINCT FROM d.recurso_anterior)) THEN
    RAISE EXCEPTION 'al deshacer no cambian los datos de la estadía' USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion_pura';
  END IF;
  RETURN NEW;
END
$$;

-- Diferido al COMMIT: no queda un «deshecho» escrito sobre una estadía que sigue igual.
CREATE FUNCTION deshacer_de_estadia_verificar_efecto() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.estadia e
     WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id
       AND NEW.accion_hecha_en = CASE NEW.accion WHEN 'ENTRADA' THEN e.entrada_registrada_en WHEN 'SALIDA' THEN e.salida_registrada_en
                                                 WHEN 'NO_SHOW' THEN e.no_show_en ELSE e.cancelada_en END
       AND e.estado = CASE NEW.accion WHEN 'ENTRADA' THEN 'EN_CASA' WHEN 'SALIDA' THEN 'FINALIZADA' WHEN 'NO_SHOW' THEN 'NO_SHOW' ELSE 'CANCELADA' END
  ) THEN
    RAISE EXCEPTION 'un deshacer sin efecto no se guarda' USING ERRCODE = '23514', CONSTRAINT = 'deshacer_de_estadia_sin_efecto';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER deshacer_de_estadia_alta BEFORE INSERT ON deshacer_de_estadia FOR EACH ROW EXECUTE FUNCTION deshacer_de_estadia_validar_alta();
CREATE TRIGGER deshacer_de_estadia_solo_insercion BEFORE UPDATE ON deshacer_de_estadia FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER deshacer_de_estadia_sin_borrado BEFORE DELETE ON deshacer_de_estadia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER deshacer_de_estadia_sin_truncate BEFORE TRUNCATE ON deshacer_de_estadia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER deshacer_de_estadia_con_efecto AFTER INSERT ON deshacer_de_estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION deshacer_de_estadia_verificar_efecto();

DROP TRIGGER estadia_cambio ON estadia;
CREATE TRIGGER estadia_cambio BEFORE UPDATE ON estadia FOR EACH ROW
  WHEN (NOT ((OLD.estado = 'EN_CASA' AND NEW.estado = 'CONFIRMADA') OR (OLD.estado = 'FINALIZADA' AND NEW.estado = 'EN_CASA')
             OR (OLD.estado IN ('CANCELADA', 'NO_SHOW') AND NEW.estado = 'CONFIRMADA')))
  EXECUTE FUNCTION estadia_validar_cambio();
CREATE TRIGGER estadia_deshacer BEFORE UPDATE ON estadia FOR EACH ROW
  WHEN ((OLD.estado = 'EN_CASA' AND NEW.estado = 'CONFIRMADA') OR (OLD.estado = 'FINALIZADA' AND NEW.estado = 'EN_CASA')
        OR (OLD.estado IN ('CANCELADA', 'NO_SHOW') AND NEW.estado = 'CONFIRMADA'))
  EXECUTE FUNCTION estadia_validar_deshacer();

REVOKE ALL ON deshacer_de_estadia FROM PUBLIC;
REVOKE ALL ON FUNCTION deshacer_de_estadia_validar_alta(), estadia_validar_deshacer(), deshacer_de_estadia_verificar_efecto() FROM PUBLIC;
GRANT SELECT ON deshacer_de_estadia TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, accion, accion_hecha_por, accion_hecha_en, motivo_anterior, salida_anterior, recurso_anterior, motivo, huella, hecho_por, hecho_en)
  ON deshacer_de_estadia TO pedernal_app;

ALTER TABLE deshacer_de_estadia ENABLE ROW LEVEL SECURITY;
ALTER TABLE deshacer_de_estadia FORCE ROW LEVEL SECURITY;
CREATE POLICY deshacer_de_estadia_app_leer ON deshacer_de_estadia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY deshacer_de_estadia_app_alta ON deshacer_de_estadia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
