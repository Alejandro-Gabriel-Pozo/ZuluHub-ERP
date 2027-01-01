-- 0420_recursos_de_agenda: además de habitaciones (por NOCHE), un `recurso` puede ser algo que se ocupa por FRANJA de horas: un profesional o una mesa (Turnos; especificación B.1 del repositorio de
-- documentos; dueño 01/01/2027). ADITIVA sobre las filas: ninguna fila cambia ni se reescribe.
--
--  * `recurso.modelo` admite 'FRANJA'. El nombre es único por sucursal DENTRO de cada modelo (la mesa «1» y la habitación «1» conviven).
--  * `recurso_de_agenda`: qué es ese recurso (PROFESIONAL o MESA), la persona del sistema que lo usa (opcional) o la mesa del salón que representa. Todo recurso FRANJA tiene la suya (al COMMIT).
--  * Lo del hotel es SOLO de recursos NOCHE, y lo impone la base: tipo de habitación, armados, bloqueo, estadía y ocupación por noches rechazan un recurso FRANJA.
--  * Toma `recurso` en exclusiva mientras revalida el modelo y rearma el índice del nombre.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. Reversión: `migraciones/reversiones/0420_revertir_recursos_de_agenda.sql`. FRENA (55000) si hay algún recurso FRANJA.

-- Los candados, en el orden en que escribe la aplicación (recurso y después lo que cuelga de él).
LOCK TABLE public.recurso, public.categoria_del_recurso, public.habitacion_armado, public.bloqueo, public.estadia, public.ocupacion_de_agenda IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF to_regclass('public.recurso') IS NULL OR to_regclass('public.habitacion_armado') IS NULL OR to_regclass('public.estadia') IS NULL
     OR to_regclass('public.ocupacion_de_agenda') IS NULL OR to_regclass('public.mesa') IS NULL OR to_regclass('public.membresia') IS NULL
     OR to_regprocedure('public.recurso_verificar_tipo()') IS NULL THEN
    RAISE EXCEPTION '0420 requiere 0002, 0038, 0168, 0172, 0173 y 0175 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.recurso_de_agenda') IS NOT NULL THEN
    RAISE EXCEPTION 'recurso_de_agenda ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.recurso DROP CONSTRAINT recurso_modelo_ck;
ALTER TABLE public.recurso ADD CONSTRAINT recurso_modelo_ck CHECK (modelo IN ('NOCHE', 'FRANJA'));
DROP INDEX public.recurso_nombre_uk;
CREATE UNIQUE INDEX recurso_nombre_uk ON public.recurso (empresa_id, sucursal_id, modelo, nombre COLLATE sucursal_nombre_ci);
GRANT INSERT (modelo) ON public.recurso TO pedernal_app;

CREATE TABLE public.recurso_de_agenda (
  recurso_id      uuid NOT NULL,                  -- el mismo id del recurso: lo manda la app (idempotencia del alta)
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  clase           text NOT NULL,
  persona_id      uuid,                           -- solo PROFESIONAL: su usuario, si tiene
  mesa_id         uuid,                           -- solo MESA
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,           -- el `ahora` de la aplicación
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT recurso_de_agenda_pkey PRIMARY KEY (empresa_id, recurso_id),
  CONSTRAINT recurso_de_agenda_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT recurso_de_agenda_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES public.recurso (id, empresa_id, sucursal_id),
  CONSTRAINT recurso_de_agenda_persona_fkey FOREIGN KEY (empresa_id, persona_id) REFERENCES public.membresia (empresa_id, persona_id),
  CONSTRAINT recurso_de_agenda_mesa_fkey FOREIGN KEY (mesa_id, empresa_id) REFERENCES public.mesa (id, empresa_id),
  CONSTRAINT recurso_de_agenda_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT recurso_de_agenda_clase_ck CHECK (
    (clase = 'PROFESIONAL' AND mesa_id IS NULL) OR (clase = 'MESA' AND mesa_id IS NOT NULL AND persona_id IS NULL)
  )
);
CREATE UNIQUE INDEX recurso_de_agenda_persona_uk ON public.recurso_de_agenda (empresa_id, sucursal_id, persona_id) WHERE persona_id IS NOT NULL;
CREATE UNIQUE INDEX recurso_de_agenda_mesa_uk ON public.recurso_de_agenda (empresa_id, mesa_id) WHERE mesa_id IS NOT NULL;

-- Lo que es del hotel no acepta un recurso FRANJA. El modelo de un recurso no cambia (recurso_inmutable, 0168): alcanza con mirarlo al escribir.
CREATE FUNCTION public.recurso_exige_noche() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recurso r WHERE r.id = NEW.recurso_id AND r.empresa_id = NEW.empresa_id AND r.modelo <> 'NOCHE') THEN
    RAISE EXCEPTION 'esto es de una habitación: el recurso no se usa por noches'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_solo_por_noches';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER categoria_del_recurso_solo_noches BEFORE INSERT ON public.categoria_del_recurso FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_noche();
CREATE TRIGGER habitacion_armado_solo_noches BEFORE INSERT OR UPDATE OF recurso_id ON public.habitacion_armado FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_noche();
CREATE TRIGGER bloqueo_solo_noches BEFORE INSERT ON public.bloqueo FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_noche();
CREATE TRIGGER estadia_solo_noches BEFORE INSERT OR UPDATE OF recurso_id ON public.estadia FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_noche();
CREATE TRIGGER ocupacion_solo_noches BEFORE INSERT ON public.ocupacion_de_agenda FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_noche();

-- La de 0168: el tipo vigente se exige solo a las habitaciones.
CREATE OR REPLACE FUNCTION public.recurso_verificar_tipo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.modelo = 'NOCHE' AND NOT EXISTS (
    SELECT 1 FROM public.categoria_del_recurso a
     WHERE a.recurso_id = NEW.id AND a.empresa_id = NEW.empresa_id AND a.vigente_desde <= NEW.activo_desde
  ) THEN
    RAISE EXCEPTION 'una habitación no existe sin su tipo vigente desde el día de alta'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_con_tipo';
  END IF;
  IF NEW.modelo = 'FRANJA' AND NOT EXISTS (SELECT 1 FROM public.recurso_de_agenda g WHERE g.recurso_id = NEW.id AND g.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'un recurso por franja no existe sin decir qué es'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_con_clase';
  END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION public.recurso_de_agenda_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el recurso lo da de alta la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'recurso_de_agenda_persona_del_contexto';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.recurso r WHERE r.id = NEW.recurso_id AND r.empresa_id = NEW.empresa_id AND r.modelo = 'FRANJA') THEN
      RAISE EXCEPTION 'solo un recurso por franja va a la agenda'
        USING ERRCODE = '23514', CONSTRAINT = 'recurso_de_agenda_por_franja';
    END IF;
    IF NEW.mesa_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.mesa m WHERE m.id = NEW.mesa_id AND m.empresa_id = NEW.empresa_id AND m.sucursal_id = NEW.sucursal_id
    ) THEN
      RAISE EXCEPTION 'la mesa es de la sucursal del recurso'
        USING ERRCODE = '23514', CONSTRAINT = 'recurso_de_agenda_mesa_de_la_sucursal';
    END IF;
  ELSIF NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.clase IS DISTINCT FROM OLD.clase OR NEW.mesa_id IS DISTINCT FROM OLD.mesa_id OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
     OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'de un recurso de agenda solo cambia su usuario'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_de_agenda_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER recurso_de_agenda_reglas BEFORE INSERT OR UPDATE ON public.recurso_de_agenda FOR EACH ROW EXECUTE FUNCTION public.recurso_de_agenda_validar();
CREATE TRIGGER recurso_de_agenda_version BEFORE UPDATE ON public.recurso_de_agenda FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER recurso_de_agenda_sin_borrado BEFORE DELETE ON public.recurso_de_agenda FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER recurso_de_agenda_sin_truncate BEFORE TRUNCATE ON public.recurso_de_agenda FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();

REVOKE ALL ON public.recurso_de_agenda FROM PUBLIC;
GRANT SELECT ON public.recurso_de_agenda TO pedernal_app;
GRANT INSERT (recurso_id, empresa_id, sucursal_id, clase, persona_id, mesa_id, creado_por, dado_de_alta_en) ON public.recurso_de_agenda TO pedernal_app;
GRANT UPDATE (persona_id) ON public.recurso_de_agenda TO pedernal_app;
ALTER TABLE public.recurso_de_agenda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurso_de_agenda FORCE ROW LEVEL SECURITY;
CREATE POLICY recurso_de_agenda_app_leer ON public.recurso_de_agenda FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY recurso_de_agenda_app_alta ON public.recurso_de_agenda FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY recurso_de_agenda_app_cambiar ON public.recurso_de_agenda FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_trigger WHERE tgfoid = 'public.recurso_exige_noche()'::regprocedure AND NOT tgisinternal) <> 5
     OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.recurso_de_agenda'::regclass AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION '0420: no quedó como debe' USING ERRCODE = '55000';
  END IF;
END
$$;
