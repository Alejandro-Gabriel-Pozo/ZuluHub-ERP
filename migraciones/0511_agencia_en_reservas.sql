-- 0511_agencia_en_reservas: qué agencia EXTERNA trajo cada habitación reservada (DEC-RES-221). No altera `estadia`.
--  * `porcentaje` es la foto al asignar: cambiar la agencia no cambia lo ya asignado.
--  * Una sola vigente por habitación. Cambiar = quitar y asignar de nuevo (queda la historia). No se borra.
--  * No se asigna a lo cancelado o a quien no se presentó. Orden de bloqueos: estadía → agencia_en_reserva.
--  * Reversión: `migraciones/reversiones/0511_revertir_agencia_en_reservas.sql`. FRENA (55000) si hay alguna fila.
DO $$
BEGIN
  IF to_regclass('public.agencia') IS NULL OR to_regclass('public.estadia') IS NULL THEN
    RAISE EXCEPTION '0511 necesita 0173 y 0510 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.agencia_en_reserva') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla agencia_en_reserva ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE agencia_en_reserva (
  id           uuid NOT NULL DEFAULT uuidv7(),
  empresa_id   uuid NOT NULL,
  sucursal_id  uuid NOT NULL,
  agencia_id   uuid NOT NULL,
  estadia_id   uuid NOT NULL,
  porcentaje   numeric(5,2) NOT NULL,
  asignada_por uuid NOT NULL,
  asignada_en  timestamptz NOT NULL,
  quitada_por  uuid,
  quitada_en   timestamptz,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agencia_en_reserva_pkey PRIMARY KEY (id),
  CONSTRAINT agencia_en_reserva_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT agencia_en_reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT agencia_en_reserva_agencia_fkey FOREIGN KEY (agencia_id, empresa_id) REFERENCES agencia (id, empresa_id),
  CONSTRAINT agencia_en_reserva_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT agencia_en_reserva_asignada_por_fkey FOREIGN KEY (asignada_por) REFERENCES persona (id),
  CONSTRAINT agencia_en_reserva_quitada_por_fkey FOREIGN KEY (quitada_por) REFERENCES persona (id),
  CONSTRAINT agencia_en_reserva_quitada_ck CHECK ((quitada_por IS NULL) = (quitada_en IS NULL)),
  CONSTRAINT agencia_en_reserva_porcentaje_ck CHECK (porcentaje BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX agencia_en_reserva_estadia_uk ON agencia_en_reserva (empresa_id, estadia_id) WHERE quitada_en IS NULL;
CREATE INDEX agencia_en_reserva_por_agencia_idx ON agencia_en_reserva (empresa_id, agencia_id, sucursal_id) WHERE quitada_en IS NULL;

CREATE FUNCTION agencia_asignacion_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_agencia public.agencia%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.asignada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la agencia la asigna la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'agencia_persona_del_contexto';
    END IF;
    IF NEW.quitada_en IS NOT NULL THEN
      RAISE EXCEPTION 'una asignación nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_nace_vigente';
    END IF;
    SELECT e.estado INTO v_estado FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR SHARE;
    IF v_estado IN ('CANCELADA', 'NO_SHOW') THEN
      RAISE EXCEPTION 'esa reserva ya no está vigente' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_viva';
    END IF;
    SELECT * INTO v_agencia FROM public.agencia a WHERE a.id = NEW.agencia_id AND a.empresa_id = NEW.empresa_id FOR SHARE;
    IF FOUND AND (NOT v_agencia.activa OR NEW.porcentaje <> v_agencia.porcentaje) THEN
      RAISE EXCEPTION 'la agencia está activa y el porcentaje es el suyo' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_de_la_agencia';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.agencia_id IS DISTINCT FROM OLD.agencia_id OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id
       OR NEW.porcentaje IS DISTINCT FROM OLD.porcentaje OR NEW.asignada_por IS DISTINCT FROM OLD.asignada_por
       OR NEW.asignada_en IS DISTINCT FROM OLD.asignada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'una asignación no cambia: se quita' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_inmutable';
    END IF;
    IF OLD.quitada_en IS NOT NULL THEN
      RAISE EXCEPTION 'se quita una sola vez' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_quitada_una_vez';
    END IF;
    IF NEW.quitada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la quita la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'agencia_persona_del_contexto';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER agencia_asignacion_validar BEFORE INSERT OR UPDATE ON agencia_en_reserva FOR EACH ROW EXECUTE FUNCTION agencia_asignacion_validar();
CREATE TRIGGER agencia_en_reserva_sin_borrado BEFORE DELETE ON agencia_en_reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER agencia_en_reserva_sin_truncate BEFORE TRUNCATE ON agencia_en_reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON agencia_en_reserva FROM PUBLIC;
GRANT SELECT ON agencia_en_reserva TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, agencia_id, estadia_id, porcentaje, asignada_por, asignada_en) ON agencia_en_reserva TO pedernal_app;
GRANT UPDATE (quitada_por, quitada_en) ON agencia_en_reserva TO pedernal_app;

ALTER TABLE agencia_en_reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE agencia_en_reserva FORCE ROW LEVEL SECURITY;
CREATE POLICY agencia_en_reserva_app_leer ON agencia_en_reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY agencia_en_reserva_app_alta ON agencia_en_reserva FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY agencia_en_reserva_app_cambiar ON agencia_en_reserva FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
