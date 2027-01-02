-- 0422_servicios_de_turno: qué servicios ofrece cada sucursal, quién atiende cada uno y de qué servicio es cada turno (Turnos; Padre 02/01/2027). ADITIVA: dos tablas y una columna.
--
--  * SIN precio propio: sale del producto del catálogo (`producto_id`, opcional) y, si hace falta, de una tarifa sobre ese producto. La seña (fija en pesos O porcentaje O ninguna) solo se SUGIERE al agendar: no retiene ni cobra.
--  * `turno.servicio_id` es NOT NULL: frena (55000) si ya hay turnos. Alcanza porque 0421 y 0422 migran juntas, antes de que exista ninguna pantalla que cargue turnos.
--  * El profesional del turno tiene que estar asignado a su servicio (clave compuesta). Desactivarlo no toca sus turnos.
--  * `ultima_asignacion_en` ordena el reparto de «cualquiera»: nace con el alta; cancelar no la devuelve (SUPUESTO (DEC-RES-213)).
--  * «No vino» (`AUSENTE`): solo desde RESERVADO, una vez; libera la franja y no cobra ni toca la seña.
--  * Nadie recibe DELETE (se desactiva). Ninguna función SECURITY DEFINER; `search_path` fijo. RLS activa y forzada. Reversión: `migraciones/reversiones/0422_revertir_servicios_de_turno.sql`.

DO $$
BEGIN
  IF to_regclass('public.turno') IS NULL THEN
    RAISE EXCEPTION '0422 requiere 0421 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.turno) THEN
    RAISE EXCEPTION '0422 necesita la tabla turno vacía: hay turnos sin servicio' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE public.servicio_de_turno (
  id               uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  nombre           text NOT NULL,
  duracion_minutos integer NOT NULL,
  producto_id      uuid,                             -- de dónde salen el precio y el IVA; sin él no se cobra por el sistema
  sena_fija        numeric(18,2),
  sena_porcentaje  smallint,
  moneda           char(3) NOT NULL DEFAULT 'ARS',   -- como valor_de_tarifa (0191) y renglon_pactado (0213)
  activo           boolean NOT NULL DEFAULT true,
  creado_por       uuid NOT NULL,
  dado_de_alta_en  timestamptz NOT NULL,             -- el `ahora` de la aplicación
  cambiado_por     uuid,
  cambiado_en      timestamptz,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  version          integer NOT NULL DEFAULT 1,
  CONSTRAINT servicio_de_turno_pkey PRIMARY KEY (id),
  CONSTRAINT servicio_de_turno_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT servicio_de_turno_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT servicio_de_turno_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES public.sucursal (id, empresa_id),
  CONSTRAINT servicio_de_turno_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES public.producto (id, empresa_id),
  CONSTRAINT servicio_de_turno_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT servicio_de_turno_cambiado_por_fkey FOREIGN KEY (cambiado_por) REFERENCES public.persona (id),
  CONSTRAINT servicio_de_turno_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  CONSTRAINT servicio_de_turno_duracion_ck CHECK (duracion_minutos BETWEEN 1 AND 1440),
  CONSTRAINT servicio_de_turno_sena_ck CHECK (
    num_nonnulls(sena_fija, sena_porcentaje) <= 1
    AND (sena_fija IS NULL OR sena_fija > 0)
    AND (sena_porcentaje IS NULL OR sena_porcentaje BETWEEN 1 AND 100)
  ),
  CONSTRAINT servicio_de_turno_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT servicio_de_turno_cambio_ck CHECK ((cambiado_por IS NULL) = (cambiado_en IS NULL))
);
CREATE UNIQUE INDEX servicio_de_turno_nombre_uk ON public.servicio_de_turno (empresa_id, sucursal_id, nombre COLLATE sucursal_nombre_ci);

CREATE TABLE public.profesional_de_servicio (
  empresa_id           uuid NOT NULL,
  sucursal_id          uuid NOT NULL,
  servicio_id          uuid NOT NULL,
  recurso_id           uuid NOT NULL,
  orden                integer NOT NULL,              -- desempate del reparto; el último, el id
  ultima_asignacion_en timestamptz NOT NULL,          -- nace con la fecha de alta; cancelar no la devuelve (SUPUESTO (DEC-RES-213))
  activo               boolean NOT NULL DEFAULT true,
  creado_por           uuid NOT NULL,
  dado_de_alta_en      timestamptz NOT NULL,
  cambiado_por         uuid,
  cambiado_en          timestamptz,
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  version              integer NOT NULL DEFAULT 1,
  CONSTRAINT profesional_de_servicio_pkey PRIMARY KEY (empresa_id, servicio_id, recurso_id),
  CONSTRAINT profesional_de_servicio_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT profesional_de_servicio_servicio_fkey FOREIGN KEY (servicio_id, empresa_id, sucursal_id) REFERENCES public.servicio_de_turno (id, empresa_id, sucursal_id),
  CONSTRAINT profesional_de_servicio_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES public.recurso (id, empresa_id, sucursal_id),
  CONSTRAINT profesional_de_servicio_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT profesional_de_servicio_cambiado_por_fkey FOREIGN KEY (cambiado_por) REFERENCES public.persona (id),
  CONSTRAINT profesional_de_servicio_orden_ck CHECK (orden >= 1),
  CONSTRAINT profesional_de_servicio_cambio_ck CHECK ((cambiado_por IS NULL) = (cambiado_en IS NULL))
);

CREATE FUNCTION public.servicio_de_turno_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el servicio lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'servicio_de_turno_persona_del_contexto';
    END IF;
  ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en OR NEW.cambiado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'un servicio no cambia de dueño ni de alta, y el cambio lo firma la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'servicio_de_turno_inmutable';
  END IF;
  -- Solo un producto de tipo SERVICIO (0426, que se aplica después: hasta entonces no hay ninguno) y vendible, como en los conceptos de una tarifa (0191). Se mira al vincularlo; lo que pase después con el producto no toca el servicio.
  IF NEW.producto_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.producto_id IS DISTINCT FROM OLD.producto_id) AND NOT EXISTS (
    SELECT 1 FROM public.producto pr WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.tipo = 'SERVICIO' AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el servicio de un turno es un producto de tipo servicio, vendible, del catálogo' USING ERRCODE = '23514', CONSTRAINT = 'servicio_de_turno_producto_vendible';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.profesional_de_servicio_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'profesional_de_servicio_persona_del_contexto';
    END IF;
    IF NEW.ultima_asignacion_en IS DISTINCT FROM NEW.dado_de_alta_en THEN
      RAISE EXCEPTION 'la última asignación nace con la fecha de alta' USING ERRCODE = '23514', CONSTRAINT = 'profesional_de_servicio_nace_con_su_alta';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.recurso_de_agenda a WHERE a.empresa_id = NEW.empresa_id AND a.recurso_id = NEW.recurso_id AND a.clase = 'PROFESIONAL') THEN
      RAISE EXCEPTION 'un servicio lo atiende un profesional' USING ERRCODE = '23514', CONSTRAINT = 'profesional_de_servicio_solo_profesional';
    END IF;
  ELSIF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.servicio_id IS DISTINCT FROM OLD.servicio_id OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en OR NEW.cambiado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'solo cambian el orden, la última asignación y el estado, firmados por la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'profesional_de_servicio_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER servicio_de_turno_reglas BEFORE INSERT OR UPDATE ON public.servicio_de_turno FOR EACH ROW EXECUTE FUNCTION public.servicio_de_turno_validar();
CREATE TRIGGER servicio_de_turno_version BEFORE UPDATE ON public.servicio_de_turno FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER servicio_de_turno_sin_borrado BEFORE DELETE ON public.servicio_de_turno FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER servicio_de_turno_sin_truncate BEFORE TRUNCATE ON public.servicio_de_turno FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER profesional_de_servicio_reglas BEFORE INSERT OR UPDATE ON public.profesional_de_servicio FOR EACH ROW EXECUTE FUNCTION public.profesional_de_servicio_validar();
CREATE TRIGGER profesional_de_servicio_version BEFORE UPDATE ON public.profesional_de_servicio FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER profesional_de_servicio_sin_borrado BEFORE DELETE ON public.profesional_de_servicio FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER profesional_de_servicio_sin_truncate BEFORE TRUNCATE ON public.profesional_de_servicio FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();

-- El turno dice de qué servicio es, y lo atiende alguien que lo tiene asignado (un profesional desactivado conserva sus turnos).
ALTER TABLE public.turno ADD COLUMN servicio_id uuid NOT NULL;
ALTER TABLE public.turno ADD CONSTRAINT turno_servicio_fkey
  FOREIGN KEY (servicio_id, empresa_id, sucursal_id) REFERENCES public.servicio_de_turno (id, empresa_id, sucursal_id);
ALTER TABLE public.turno ADD CONSTRAINT turno_profesional_del_servicio_fkey
  FOREIGN KEY (empresa_id, servicio_id, recurso_id) REFERENCES public.profesional_de_servicio (empresa_id, servicio_id, recurso_id);

-- «No vino» (AUSENTE): quién y cuándo, y su motivo de liberación.
ALTER TABLE public.turno ADD COLUMN ausente_por uuid, ADD COLUMN ausente_en timestamptz;
ALTER TABLE public.turno ADD CONSTRAINT turno_ausente_por_fkey FOREIGN KEY (ausente_por) REFERENCES public.persona (id);
ALTER TABLE public.turno DROP CONSTRAINT turno_estado_ck;
ALTER TABLE public.turno ADD CONSTRAINT turno_estado_ck CHECK (estado IN ('RESERVADO', 'CANCELADO', 'AUSENTE'));
ALTER TABLE public.turno ADD CONSTRAINT turno_ausente_ck CHECK ((estado = 'AUSENTE') = (ausente_por IS NOT NULL) AND (ausente_por IS NULL) = (ausente_en IS NULL));
ALTER TABLE public.ocupacion_de_franja DROP CONSTRAINT ocupacion_de_franja_liberacion_ck;
ALTER TABLE public.ocupacion_de_franja ADD CONSTRAINT ocupacion_de_franja_liberacion_ck CHECK (
  vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
  AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('TURNO_CANCELADO', 'TURNO_AUSENTE', 'VENCIDA'))
  AND (motivo_de_liberacion IS DISTINCT FROM 'VENCIDA' OR coalesce(vence_en <= liberada_en, false))
);

-- Igual que en 0421, más `servicio_id` entre lo que no cambia y la salida a AUSENTE.
CREATE OR REPLACE FUNCTION public.turno_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el turno lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'turno_persona_del_contexto';
    END IF;
    IF NEW.estado <> 'RESERVADO' THEN
      RAISE EXCEPTION 'un turno nace reservado' USING ERRCODE = '23514', CONSTRAINT = 'turno_nace_reservado';
    END IF;
  ELSE
    IF OLD.estado <> 'RESERVADO' OR NEW.estado NOT IN ('CANCELADO', 'AUSENTE')
       OR (NEW.estado = 'CANCELADO' AND NEW.cancelado_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'AUSENTE' AND NEW.ausente_por IS DISTINCT FROM public.app_persona_id())
       OR NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.servicio_id IS DISTINCT FROM OLD.servicio_id
       OR NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.fin IS DISTINCT FROM OLD.fin
       OR NEW.cliente IS DISTINCT FROM OLD.cliente OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
       OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'de un turno solo cambia que se cancela o que no vino, una vez' USING ERRCODE = '23514', CONSTRAINT = 'turno_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.turno_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_turno uuid;
  v_actual public.turno%ROWTYPE;
  v_total integer;
  v_iguales integer;
BEGIN
  IF TG_TABLE_NAME = 'turno' THEN
    v_turno := NEW.id;
  ELSE
    v_turno := NEW.turno_id;
  END IF;
  IF v_turno IS NULL THEN
    RETURN NULL;
  END IF;
  -- Se lee lo de ahora, no la fila del evento (disparador diferido).
  SELECT * INTO v_actual FROM public.turno WHERE id = v_turno AND empresa_id = NEW.empresa_id;
  SELECT count(*), count(*) FILTER (WHERE o.recurso_id = v_actual.recurso_id AND o.tramo = tstzrange(v_actual.inicio, v_actual.fin, '[)'))
    INTO v_total, v_iguales
    FROM public.ocupacion_de_franja o WHERE o.turno_id = v_turno AND o.empresa_id = NEW.empresa_id AND o.vigente;
  -- Una retenida que venció ya no ocupa: es la única forma de que uno reservado quede sin su tramo.
  IF v_actual.estado = 'RESERVADO' AND v_total = 0 AND EXISTS (
    SELECT 1 FROM public.ocupacion_de_franja o WHERE o.turno_id = v_turno AND o.empresa_id = NEW.empresa_id AND o.motivo_de_liberacion = 'VENCIDA'
  ) THEN
    RETURN NULL;
  END IF;
  IF (v_actual.estado <> 'RESERVADO' AND v_total <> 0) OR (v_actual.estado = 'RESERVADO' AND (v_total <> 1 OR v_iguales <> 1)) THEN
    RAISE EXCEPTION 'un turno ocupa exactamente su tramo, y uno cancelado o ausente no ocupa nada' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

REVOKE ALL ON public.servicio_de_turno, public.profesional_de_servicio FROM PUBLIC;
GRANT SELECT ON public.servicio_de_turno, public.profesional_de_servicio TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, nombre, duracion_minutos, producto_id, sena_fija, sena_porcentaje, moneda, creado_por, dado_de_alta_en) ON public.servicio_de_turno TO pedernal_app;
GRANT UPDATE (nombre, duracion_minutos, producto_id, sena_fija, sena_porcentaje, activo, cambiado_por, cambiado_en) ON public.servicio_de_turno TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, servicio_id, recurso_id, orden, ultima_asignacion_en, creado_por, dado_de_alta_en) ON public.profesional_de_servicio TO pedernal_app;
GRANT UPDATE (orden, ultima_asignacion_en, activo, cambiado_por, cambiado_en) ON public.profesional_de_servicio TO pedernal_app;
GRANT INSERT (servicio_id) ON public.turno TO pedernal_app;
GRANT UPDATE (ausente_por, ausente_en) ON public.turno TO pedernal_app;

ALTER TABLE public.servicio_de_turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servicio_de_turno FORCE ROW LEVEL SECURITY;
ALTER TABLE public.profesional_de_servicio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profesional_de_servicio FORCE ROW LEVEL SECURITY;
CREATE POLICY servicio_de_turno_app_leer ON public.servicio_de_turno FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY servicio_de_turno_app_alta ON public.servicio_de_turno FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY servicio_de_turno_app_cambiar ON public.servicio_de_turno FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY profesional_de_servicio_app_leer ON public.profesional_de_servicio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY profesional_de_servicio_app_alta ON public.profesional_de_servicio FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY profesional_de_servicio_app_cambiar ON public.profesional_de_servicio FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
