-- 0490_consultas_de_alojamiento (ADITIVA): consulta, contadores contra abuso y rol pedernal_formulario.
DO $$
BEGIN
  IF to_regclass('public.reserva') IS NULL OR to_regclass('public.parte') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0490 requiere 0176 y 0034 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.consulta') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla consulta ya existe: revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Rol nuevo (mismo bloque endurecido de 0008).
DO $$
DECLARE
  r constant text := 'pedernal_formulario';
  ajenas text;
  topes constant text[] := ARRAY[
    'statement_timeout=30s', 'idle_in_transaction_session_timeout=60s', 'lock_timeout=15s'
  ];
  tope text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
    EXECUTE format(
      'CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT',
      r
    );
  END IF;

  -- Igual que en 0001: un rol limitado no puede heredar poderes de otro.
  SELECT string_agg(format('%s es miembro de %s', m.rolname, g.rolname), ', ' ORDER BY g.rolname)
    INTO ajenas
    FROM pg_auth_members am
    JOIN pg_roles m ON m.oid = am.member
    JOIN pg_roles g ON g.oid = am.roleid
   WHERE m.rolname = r;
  IF ajenas IS NOT NULL THEN
    RAISE EXCEPTION 'los roles de Pedernal no pueden ser miembros de otros roles (%): revocar la pertenencia y repetir', ajenas
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE rolname = r
       AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit)
  ) THEN
    EXECUTE format(
      'ALTER ROLE %I NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT', r
    );
  END IF;

  FOREACH tope IN ARRAY topes
  LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_db_role_setting s
        JOIN pg_roles ro ON ro.oid = s.setrole
       WHERE ro.rolname = r AND s.setdatabase = 0 AND tope = ANY (s.setconfig)
    ) THEN
      EXECUTE format('ALTER ROLE %I SET %s = %L', r, split_part(tope, '=', 1), split_part(tope, '=', 2));
    END IF;
  END LOOP;

  -- Sin objetos temporales (cierra la suplantación por `pg_temp`, como en 0001).
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM %I', current_database(), r);
END
$$;

CREATE TABLE public.consulta (
  id                  uuid NOT NULL DEFAULT uuidv7(),     -- lo manda la pantalla: idempotencia
  empresa_id          uuid NOT NULL,
  sucursal_id         uuid NOT NULL,
  origen              text NOT NULL,
  nombre              text NOT NULL,
  telefono            text,
  email               text,
  entrada             date NOT NULL,
  salida              date NOT NULL,
  adultos             integer NOT NULL,
  menores             integer NOT NULL DEFAULT 0,
  mensaje             text,
  estado              text NOT NULL DEFAULT 'NUEVA',
  motivo_de_descarte  text,
  parte_id            uuid,                               -- se fija una vez
  reserva_id          uuid,                               -- solo al reservar
  creada_por          uuid,                               -- NULL: formulario público
  recibida_en         timestamptz NOT NULL,
  para_revisar        boolean NOT NULL DEFAULT false,      -- entró con el tope de la empresa superado: se guarda igual, aparte
  anonimizada_en      timestamptz,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  actualizado_en      timestamptz NOT NULL DEFAULT now(),
  version             integer NOT NULL DEFAULT 1,
  CONSTRAINT consulta_pkey PRIMARY KEY (id),
  CONSTRAINT consulta_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT consulta_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT consulta_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES public.sucursal (id, empresa_id),
  CONSTRAINT consulta_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES public.parte (id, empresa_id),
  CONSTRAINT consulta_reserva_fkey FOREIGN KEY (reserva_id, empresa_id, sucursal_id) REFERENCES public.reserva (id, empresa_id, sucursal_id),
  CONSTRAINT consulta_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES public.persona (id),
  CONSTRAINT consulta_para_revisar_ck CHECK (NOT para_revisar OR origen = 'FORMULARIO'),
  CONSTRAINT consulta_origen_ck CHECK (origen IN ('MOSTRADOR', 'FORMULARIO') AND (origen = 'MOSTRADOR') = (creada_por IS NOT NULL)),
  CONSTRAINT consulta_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 120)),
  CONSTRAINT consulta_telefono_ck CHECK (telefono IS NULL OR (telefono = btrim(telefono) AND char_length(telefono) BETWEEN 1 AND 40 AND telefono ~ '^[[:print:]]+$')),
  CONSTRAINT consulta_email_ck CHECK (email IS NULL OR (email = lower(btrim(email)) AND email LIKE '%_@_%' AND email ~ '^[[:graph:]]+$' AND char_length(email) <= 254)),
  CONSTRAINT consulta_contacto_ck CHECK (anonimizada_en IS NOT NULL OR telefono IS NOT NULL OR email IS NOT NULL),
  CONSTRAINT consulta_anonimizada_ck CHECK (anonimizada_en IS NULL OR (nombre = 'Anonimizada' AND telefono IS NULL AND email IS NULL AND mensaje IS NULL AND motivo_de_descarte IS NULL)),
  CONSTRAINT consulta_fechas_ck CHECK (entrada >= date '2000-01-01' AND salida <= date '2201-01-01' AND salida > entrada AND salida - entrada <= 366),
  CONSTRAINT consulta_personas_ck CHECK (adultos BETWEEN 1 AND 99 AND menores BETWEEN 0 AND 99),
  CONSTRAINT consulta_mensaje_ck CHECK (mensaje IS NULL OR texto_de_catalogo_valido(mensaje, 500)),
  CONSTRAINT consulta_estado_ck CHECK (estado IN ('NUEVA', 'EN_SEGUIMIENTO', 'RESERVADA', 'DESCARTADA')),
  CONSTRAINT consulta_descarte_ck CHECK (motivo_de_descarte IS NULL OR (estado = 'DESCARTADA' AND texto_de_catalogo_valido(motivo_de_descarte, 200))),
  CONSTRAINT consulta_reserva_ck CHECK ((estado = 'RESERVADA') = (reserva_id IS NOT NULL))
);
CREATE INDEX consulta_por_estado_idx ON public.consulta (empresa_id, sucursal_id, estado, recibida_en DESC, id);
CREATE INDEX consulta_por_parte_idx ON public.consulta (empresa_id, parte_id) WHERE parte_id IS NOT NULL;

CREATE FUNCTION public.consulta_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'NUEVA' OR NEW.parte_id IS NOT NULL OR NEW.reserva_id IS NOT NULL OR NEW.anonimizada_en IS NOT NULL THEN
      RAISE EXCEPTION 'una consulta nace nueva y sin vínculos' USING ERRCODE = '23514', CONSTRAINT = 'consulta_nace_nueva';
    END IF;
    IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la consulta la carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'consulta_persona_del_contexto';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.origen IS DISTINCT FROM OLD.origen OR NEW.entrada IS DISTINCT FROM OLD.entrada OR NEW.salida IS DISTINCT FROM OLD.salida
     OR NEW.adultos IS DISTINCT FROM OLD.adultos OR NEW.menores IS DISTINCT FROM OLD.menores OR NEW.creada_por IS DISTINCT FROM OLD.creada_por
     OR NEW.recibida_en IS DISTINCT FROM OLD.recibida_en OR NEW.para_revisar IS DISTINCT FROM OLD.para_revisar OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'lo que se consultó no cambia' USING ERRCODE = '23514', CONSTRAINT = 'consulta_inmutable';
  END IF;
  -- Anonimizada: no se reabre, no se descarta ni se reserva.
  IF OLD.anonimizada_en IS NOT NULL AND (NEW.estado IS DISTINCT FROM OLD.estado OR NEW.reserva_id IS DISTINCT FROM OLD.reserva_id
     OR NEW.parte_id IS DISTINCT FROM OLD.parte_id) THEN
    RAISE EXCEPTION 'una consulta anonimizada no cambia más' USING ERRCODE = '23514', CONSTRAINT = 'consulta_anonimizada_cerrada';
  END IF;
  IF (NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.mensaje IS DISTINCT FROM OLD.mensaje) AND NOT (OLD.anonimizada_en IS NULL AND NEW.anonimizada_en IS NOT NULL) THEN
    RAISE EXCEPTION 'el contacto solo cambia al anonimizar' USING ERRCODE = '23514', CONSTRAINT = 'consulta_inmutable';
  END IF;
  IF OLD.anonimizada_en IS NOT NULL AND NEW.anonimizada_en IS DISTINCT FROM OLD.anonimizada_en THEN
    RAISE EXCEPTION 'anonimizar no se deshace' USING ERRCODE = '23514', CONSTRAINT = 'consulta_inmutable';
  END IF;
  IF OLD.parte_id IS NOT NULL AND NEW.parte_id IS DISTINCT FROM OLD.parte_id THEN
    RAISE EXCEPTION 'el cliente de una consulta se fija una vez' USING ERRCODE = '23514', CONSTRAINT = 'consulta_parte_fija';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (
       (OLD.estado = 'NUEVA' AND NEW.estado IN ('EN_SEGUIMIENTO', 'RESERVADA', 'DESCARTADA'))
    OR (OLD.estado = 'EN_SEGUIMIENTO' AND NEW.estado IN ('RESERVADA', 'DESCARTADA'))
    OR (OLD.estado = 'DESCARTADA' AND NEW.estado = 'EN_SEGUIMIENTO')) THEN
    RAISE EXCEPTION 'cambio de estado no permitido' USING ERRCODE = '23514', CONSTRAINT = 'consulta_transicion';
  END IF;
  IF OLD.estado = 'RESERVADA' AND NEW.reserva_id IS DISTINCT FROM OLD.reserva_id THEN
    RAISE EXCEPTION 'la reserva de una consulta no cambia' USING ERRCODE = '23514', CONSTRAINT = 'consulta_transicion';
  END IF;
  RETURN NEW;
END
$$;

CREATE TABLE public.limite_de_consulta (           -- dato técnico (HMAC), sin auditoría, como en 0008
  empresa_id     uuid NOT NULL REFERENCES public.empresa (id),
  clave          text NOT NULL,
  ventana        text NOT NULL,
  ventana_inicio timestamptz NOT NULL,
  cuenta         integer NOT NULL DEFAULT 1,
  CONSTRAINT limite_de_consulta_pkey PRIMARY KEY (empresa_id, clave, ventana, ventana_inicio),
  CONSTRAINT limite_de_consulta_clave_ck CHECK (clave ~ '^((ip|contacto):[0-9a-f]{64}|global:consultas)$'),
  CONSTRAINT limite_de_consulta_ventana_ck CHECK (ventana IN ('HORA', 'DIA', 'SEMANA')),
  CONSTRAINT limite_de_consulta_cuenta_ck CHECK (cuenta >= 1)
);
CREATE FUNCTION public.limite_de_consulta_solo_sube() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.empresa_id <> OLD.empresa_id OR NEW.clave <> OLD.clave OR NEW.ventana <> OLD.ventana
     OR NEW.ventana_inicio <> OLD.ventana_inicio OR NEW.cuenta <> OLD.cuenta + 1 THEN
    RAISE EXCEPTION 'un contador solo sube de a uno' USING ERRCODE = '23514', CONSTRAINT = 'limite_de_consulta_solo_sube';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER consulta_reglas BEFORE INSERT OR UPDATE ON public.consulta FOR EACH ROW EXECUTE FUNCTION public.consulta_validar();
CREATE TRIGGER consulta_version BEFORE UPDATE ON public.consulta FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER consulta_sin_borrado BEFORE DELETE ON public.consulta FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER consulta_sin_truncate BEFORE TRUNCATE ON public.consulta FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER limite_de_consulta_cambio BEFORE UPDATE ON public.limite_de_consulta FOR EACH ROW EXECUTE FUNCTION public.limite_de_consulta_solo_sube();

REVOKE ALL ON public.consulta, public.limite_de_consulta FROM PUBLIC;
GRANT SELECT ON public.consulta TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, origen, nombre, telefono, email, entrada, salida, adultos, menores, mensaje, creada_por, recibida_en) ON public.consulta TO pedernal_app;
GRANT UPDATE (estado, motivo_de_descarte, parte_id, reserva_id, nombre, telefono, email, mensaje, anonimizada_en) ON public.consulta TO pedernal_app;

GRANT USAGE ON SCHEMA public TO pedernal_formulario;
GRANT EXECUTE ON FUNCTION contexto_firmado(), app_empresa_id(), app_persona_id(), texto_de_catalogo_valido(text, integer), empresa_operable(uuid) TO pedernal_formulario;
-- Lo que lee empresa_operable(): el estado de la empresa del contexto y el de su cuenta, y nada más.
GRANT SELECT (id, tenant_id, estado) ON public.empresa TO pedernal_formulario;
GRANT SELECT (id, estado) ON public.tenant TO pedernal_formulario;
GRANT INSERT (id, empresa_id, sucursal_id, origen, nombre, telefono, email, entrada, salida, adultos, menores, mensaje, recibida_en, para_revisar) ON public.consulta TO pedernal_formulario;
GRANT INSERT (empresa_id, accion, entidad, entidad_id) ON public.auditoria_empresa TO pedernal_formulario;
GRANT SELECT, DELETE ON public.limite_de_consulta TO pedernal_formulario;
GRANT INSERT (empresa_id, clave, ventana, ventana_inicio, cuenta), UPDATE (cuenta) ON public.limite_de_consulta TO pedernal_formulario;

ALTER TABLE public.consulta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consulta FORCE ROW LEVEL SECURITY;
ALTER TABLE public.limite_de_consulta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.limite_de_consulta FORCE ROW LEVEL SECURITY;
CREATE POLICY consulta_app_leer ON public.consulta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY consulta_app_alta ON public.consulta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND origen = 'MOSTRADOR');
CREATE POLICY consulta_app_cambiar ON public.consulta FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
-- El formulario: solo con contexto firmado de esa empresa; no lee ni cambia consultas. Que la empresa opere lo exige también la base; que tenga el formulario encendido, el servidor antes de firmar.
CREATE POLICY consulta_formulario_alta ON public.consulta FOR INSERT TO pedernal_formulario
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND origen = 'FORMULARIO' AND creada_por IS NULL);
CREATE POLICY empresa_formulario_leer ON public.empresa FOR SELECT TO pedernal_formulario USING (id = (SELECT app_empresa_id()));
CREATE POLICY tenant_formulario_leer ON public.tenant FOR SELECT TO pedernal_formulario
  USING (id IN (SELECT e.tenant_id FROM public.empresa e WHERE e.id = (SELECT app_empresa_id())));
CREATE POLICY auditoria_empresa_formulario_alta ON public.auditoria_empresa FOR INSERT TO pedernal_formulario
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND actor_persona_id IS NULL AND accion = 'consulta.recibida' AND entidad = 'consulta' AND antes IS NULL AND despues IS NULL);
CREATE POLICY limite_de_consulta_leer ON public.limite_de_consulta FOR SELECT TO pedernal_formulario USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY limite_de_consulta_alta ON public.limite_de_consulta FOR INSERT TO pedernal_formulario WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND cuenta = 1);
CREATE POLICY limite_de_consulta_cambiar ON public.limite_de_consulta FOR UPDATE TO pedernal_formulario
  USING (empresa_id = (SELECT app_empresa_id())) WITH CHECK (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY limite_de_consulta_purgar ON public.limite_de_consulta FOR DELETE TO pedernal_formulario
  USING (empresa_id = (SELECT app_empresa_id()) AND ventana_inicio < now() - interval '8 days');
