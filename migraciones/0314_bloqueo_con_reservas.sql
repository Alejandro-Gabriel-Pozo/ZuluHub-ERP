-- 0314_bloqueo_con_reservas: una habitación que ya tiene reservas se puede bloquear (acta A-112 punto 11, DEC-RES-143): no cancela ni mueve ninguna; las noches reservadas que caen dentro del
-- bloqueo quedan marcadas y la reserva aparece en «Para resolver» hasta reubicarla. ADITIVA sobre las filas: una columna nueva vacía; ninguna fila cambia.
--
--  * `ocupacion_de_agenda.bajo_bloqueo_id`: la ocupación de ESTADÍA que convive con ese bloqueo. Solo lo marcado sale de la exclusión de 0172; las estadías marcadas tienen su propia exclusión,
--    así dos estadías NUNCA se superponen (marcadas entre sí las frena la segunda; marcada contra sin marcar, la ocupación del bloqueo, que sigue en la primera).
--  * La marca no la decide el código: la base exige, DIFERIDO AL COMMIT, que la habitación y las noches marcadas estén dentro del tramo vigente del bloqueo (también al levantarlo: levantar y
--    volver a marcar libre es una sola transacción o no pasa) y, al alta, que la estadía YA tuviera esas noches en esa habitación (no se vende una noche bloqueada marcándola).
--  * Una ocupación sigue sin cambiar: marcar y desmarcar es liberar y volver a ocupar.
--  * El recreo de la exclusión toma la tabla en exclusiva mientras arma el índice.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. Reversión: `migraciones/reversiones/0314_revertir_bloqueo_con_reservas.sql`. FRENA (55000) si hay algo marcado.

-- Primera sentencia: los dos candados en el orden en que escribe la aplicación (`bloqueo` y después `ocupacion_de_agenda`), para no cruzarse con el tráfico.
LOCK TABLE public.bloqueo, public.ocupacion_de_agenda IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF to_regclass('public.ocupacion_de_agenda') IS NULL OR to_regclass('public.estadia') IS NULL
     OR to_regprocedure('public.ocupacion_validar_alta()') IS NULL THEN
    RAISE EXCEPTION '0314 requiere 0172 y 0173 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.ocupacion_de_agenda') AND attname = 'bajo_bloqueo_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'la columna de 0314 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE ocupacion_de_agenda ADD COLUMN bajo_bloqueo_id uuid;
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_bajo_bloqueo_fkey FOREIGN KEY (bajo_bloqueo_id, empresa_id, sucursal_id) REFERENCES bloqueo (id, empresa_id, sucursal_id);
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_bajo_bloqueo_de_estadia_ck CHECK (bajo_bloqueo_id IS NULL OR estadia_id IS NOT NULL);

ALTER TABLE ocupacion_de_agenda DROP CONSTRAINT ocupacion_liberacion_ck;
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL
         OR (bloqueo_id IS NOT NULL AND motivo_de_liberacion = 'BLOQUEO_LEVANTADO')
         OR (estadia_id IS NOT NULL AND motivo_de_liberacion IN
              ('ESTADIA_CANCELADA', 'NO_SHOW', 'SALIDA_ANTICIPADA', 'ESTADIA_REPROGRAMADA', 'BLOQUEO_CARGADO', 'BLOQUEO_RETIRADO')))
  );

ALTER TABLE ocupacion_de_agenda DROP CONSTRAINT ocupacion_de_agenda_sin_superposicion;
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_de_agenda_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, recurso_id WITH =, noches WITH &&
  ) WHERE (vigente AND bajo_bloqueo_id IS NULL);
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_bajo_bloqueo_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, recurso_id WITH =, noches WITH &&
  ) WHERE (vigente AND bajo_bloqueo_id IS NOT NULL);
CREATE INDEX ocupacion_bajo_bloqueo_idx ON ocupacion_de_agenda (empresa_id, bajo_bloqueo_id) WHERE vigente AND bajo_bloqueo_id IS NOT NULL;

-- La ocupación nace vigente. La de un bloqueo, como en 0172. La de una estadía, de una estadía abierta (0173) y, si va marcada, con noches que la estadía ya tenía en esa habitación (las
-- filas que sigue teniendo o las que esta misma transacción acaba de liberar: llevan el mismo instante). Una FINALIZADA solo vuelve a ocupar lo que esta misma transacción le liberó al
-- levantar un bloqueo: a la que salió hoy desde una habitación bloqueada hay que desmarcarle la noche.
CREATE OR REPLACE FUNCTION ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_ya_la_tenia boolean;
BEGIN
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_nace_vigente';
  END IF;
  IF NEW.bloqueo_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.bloqueo b
       WHERE b.id = NEW.bloqueo_id AND b.empresa_id = NEW.empresa_id AND b.recurso_id = NEW.recurso_id
         AND lower(NEW.noches) >= b.desde AND upper(NEW.noches) <= b.hasta
    ) THEN
      RAISE EXCEPTION 'la ocupación es de la habitación del bloqueo y de noches dentro del bloqueo'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_del_bloqueo';
    END IF;
  ELSE
    SELECT e.estado INTO v_estado FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id;
    IF v_estado IS NULL OR NOT (v_estado IN ('CONFIRMADA', 'EN_CASA') OR (v_estado = 'FINALIZADA' AND COALESCE((
      SELECT range_agg(o.noches) @> NEW.noches FROM public.ocupacion_de_agenda o
       WHERE o.empresa_id = NEW.empresa_id AND o.estadia_id = NEW.estadia_id AND o.recurso_id = NEW.recurso_id
         AND o.motivo_de_liberacion = 'BLOQUEO_RETIRADO' AND o.liberada_en = NEW.creada_en
    ), false))) THEN
      RAISE EXCEPTION 'la ocupación es de una estadía abierta'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_la_estadia';
    END IF;
    IF NEW.bajo_bloqueo_id IS NOT NULL THEN
      v_ya_la_tenia := COALESCE((
        SELECT range_agg(o.noches) @> NEW.noches FROM public.ocupacion_de_agenda o
         WHERE o.empresa_id = NEW.empresa_id AND o.estadia_id = NEW.estadia_id AND o.recurso_id = NEW.recurso_id
           AND (o.vigente OR o.liberada_en = NEW.creada_en)
      ), false);
      IF NOT v_ya_la_tenia THEN
        RAISE EXCEPTION 'una noche bloqueada solo la conserva quien ya la tenía'
          USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_bajo_bloqueo_sin_noche_previa';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION ocupacion_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.noches IS DISTINCT FROM OLD.noches OR NEW.bloqueo_id IS DISTINCT FROM OLD.bloqueo_id
     OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id OR NEW.bajo_bloqueo_id IS DISTINCT FROM OLD.bajo_bloqueo_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'una ocupación no cambia: se libera'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_inmutable';
  END IF;
  IF NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación pasa una sola vez de vigente a liberada'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_una_sola_liberacion';
  END IF;
  RETURN NEW;
END
$$;

-- DIFERIDO AL COMMIT, desde las DOS tablas: toda ocupación vigente marcada está en la habitación de su bloqueo y dentro de sus noches efectivas. Quien levante un bloqueo sin volver a marcar
-- libres sus noches no confirma nada.
CREATE FUNCTION ocupacion_verificar_bajo_bloqueo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_bloqueo uuid;
BEGIN
  IF TG_TABLE_NAME = 'bloqueo' THEN
    v_bloqueo := NEW.id;
  ELSE
    v_bloqueo := NEW.bajo_bloqueo_id;
  END IF;
  IF v_bloqueo IS NULL THEN
    RETURN NULL;
  END IF;
  -- Se lee lo de ahora, no la fila del evento (ver `bloqueo_verificar_ocupacion`).
  IF EXISTS (
    SELECT 1 FROM public.ocupacion_de_agenda o
      JOIN public.bloqueo b ON b.id = o.bajo_bloqueo_id AND b.empresa_id = o.empresa_id
     WHERE o.empresa_id = NEW.empresa_id AND o.bajo_bloqueo_id = v_bloqueo AND o.vigente
       AND (o.recurso_id <> b.recurso_id OR NOT (daterange(b.desde, COALESCE(b.levantado_desde, b.hasta), '[)') @> o.noches))
  ) THEN
    RAISE EXCEPTION 'una noche marcada como bloqueada está dentro de un bloqueo vigente de su habitación'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_bajo_bloqueo_cubierta';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER ocupacion_bajo_bloqueo_cubierta AFTER INSERT OR UPDATE ON ocupacion_de_agenda
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ocupacion_verificar_bajo_bloqueo();
CREATE CONSTRAINT TRIGGER bloqueo_cubre_lo_marcado AFTER UPDATE ON bloqueo
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ocupacion_verificar_bajo_bloqueo();

GRANT INSERT (bajo_bloqueo_id) ON ocupacion_de_agenda TO pedernal_app;
