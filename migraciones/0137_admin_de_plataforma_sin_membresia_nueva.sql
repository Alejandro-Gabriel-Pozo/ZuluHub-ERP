-- 0137_admin_de_plataforma_sin_membresia_nueva: un administrador de plataforma no puede recibir una invitación ni una membresía NUEVA en una empresa (decisión F5; P6 de 0004; hallazgo H1 de la auditoría de invariantes).
-- Hoy la base solo vigila un sentido: no se da de alta ni se reactiva un administrador cuyo email ya tiene membresía (`admin_plataforma_validar`, 0004). El inverso (invitar o dar membresía al email de un administrador)
-- lo chequeaban solo el alta del gerente y su reenvío, en el código: `invitarUsuario` (tipo USUARIO) no, y el rol de la aplicación no puede leer `admin_plataforma`. Así un gerente podía invitar, por error o a propósito, el email de
-- un empleado de Pedernal, que al aceptar quedaba con rol en esa empresa y con acceso a datos de una empresa en marcha (P5).
--
-- ADITIVA: una función de lectura y tres disparadores BEFORE INSERT. No cambia ninguna tabla, columna ni dato existentes; lo ya guardado no se revisa ni se toca (la consulta C-12 de la auditoría lista lo que hubiera quedado).
--  * `email_es_de_admin_activo(text)`: SECURITY DEFINER, solo lee `admin_plataforma` (que tiene RLS forzada y solo la lee `pedernal_plataforma`). Normaliza el texto con la misma expresión de `admin_plataforma_email_ck`
--    (`lower(btrim(...))`), así un email sin normalizar no esquiva el chequeo. NO se concede a ningún rol de la aplicación (se revoca de PUBLIC): solo la llaman los disparadores, que son SECURITY DEFINER; de otro modo
--    cualquier rol podría preguntar «¿este email es de un administrador?». FALLA CERRADO: si el dueño de la función no evade la RLS, la tabla se vería vacía y el chequeo pasaría en silencio; en ese caso la función rechaza (42501).
--  * `invitacion` BEFORE INSERT: ninguna invitación nueva (de cualquier tipo, incluido el reenvío, que crea una nueva) nace para el email de un administrador activo. Restricción `invitacion_email_de_admin_de_plataforma`.
--  * `membresia` y `membresia_tenant` BEFORE INSERT: la persona de la membresía nueva no puede tener el email de un administrador activo. Es la defensa en la ACEPTACIÓN: una invitación que ya estaba pendiente cuando se dio de alta al
--    administrador no se convierte en membresía. Restricciones `membresia_persona_no_es_admin_de_plataforma` y `membresia_tenant_persona_no_es_admin_de_plataforma`.
--    Una persona que no existe (el email sale `''`, que ningún administrador tiene) sigue su camino: la rechaza la clave foránea como antes.
--  * Los errores son 23514 con el nombre de la restricción, como los demás disparadores de identidad; el código los traduce y la pantalla muestra el genérico (no revela que el email es de un administrador).
--  * Un administrador DADO DE BAJA (`activo = false`) no cuenta: puede recibir invitaciones y membresías. Si se lo reactiva con membresías, ya lo frena `admin_plataforma_validar`.
-- Reversión aparte y revisada: `migraciones/reversiones/0137_revertir_admin_de_plataforma_sin_membresia_nueva.sql` (quita los disparadores y las funciones; no toca datos).
-- COMPATIBLE HACIA ATRÁS: el código de antes sigue andando (solo gana el rechazo de lo que no debía pasar). DEPENDE de 0002 (identidad), de 0001 (membresia_tenant) y de 0004 (admin_plataforma); se comprueba al empezar.
-- Probada por `test/integracion/admin-de-plataforma-sin-membresia-nueva-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.admin_plataforma') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.invitacion') IS NULL
     OR to_regclass('public.membresia') IS NULL OR to_regclass('public.membresia_tenant') IS NULL THEN
    RAISE EXCEPTION '0137 necesita las tablas de identidad (0001, 0002) y admin_plataforma (0004) aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.email_es_de_admin_activo(text)') IS NOT NULL THEN
    RAISE EXCEPTION 'email_es_de_admin_activo nace en 0137: ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION public.email_es_de_admin_activo(p_email text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF p_email IS NULL THEN
    RAISE EXCEPTION 'no se puede decidir si un email es de un administrador de plataforma sin el email' USING ERRCODE = '22004';
  END IF;
  -- `admin_plataforma` tiene RLS forzada y solo una política para `pedernal_plataforma`: sin evadirla, el dueño la ve vacía y todo email parecería libre. Falla cerrado.
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = current_user AND (r.rolsuper OR r.rolbypassrls)) THEN
    RAISE EXCEPTION 'el dueño de email_es_de_admin_activo no evade la RLS: no se puede leer admin_plataforma' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.admin_plataforma a
    WHERE a.email = lower(btrim(p_email)) AND a.activo
  );
END
$$;
REVOKE ALL ON FUNCTION public.email_es_de_admin_activo(text) FROM PUBLIC;

CREATE FUNCTION public.invitacion_sin_email_de_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF public.email_es_de_admin_activo(NEW.email) THEN
    RAISE EXCEPTION 'no se puede invitar al email de un administrador de plataforma'
      USING ERRCODE = '23514', CONSTRAINT = 'invitacion_email_de_admin_de_plataforma';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.invitacion_sin_email_de_admin() FROM PUBLIC;

CREATE TRIGGER invitacion_sin_email_de_admin BEFORE INSERT ON invitacion
  FOR EACH ROW EXECUTE FUNCTION public.invitacion_sin_email_de_admin();

-- Sirve a `membresia` y a `membresia_tenant` (las dos tienen `persona_id`): el nombre de la restricción sale de la tabla.
CREATE FUNCTION public.membresia_sin_admin_de_plataforma() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_email text;
BEGIN
  SELECT p.email INTO v_email FROM public.persona p WHERE p.id = NEW.persona_id;
  -- Con `COALESCE` la función se llama SIEMPRE (también para una persona que no se ve o no existe): así su comprobación de que el dueño evade la RLS corre siempre y no hay un camino que pase sin mirar.
  IF public.email_es_de_admin_activo(COALESCE(v_email, '')) THEN
    RAISE EXCEPTION 'un administrador de plataforma no puede tener membresías en ninguna empresa'
      USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_persona_no_es_admin_de_plataforma';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.membresia_sin_admin_de_plataforma() FROM PUBLIC;

CREATE TRIGGER membresia_sin_admin_de_plataforma BEFORE INSERT ON membresia
  FOR EACH ROW EXECUTE FUNCTION public.membresia_sin_admin_de_plataforma();
CREATE TRIGGER membresia_tenant_sin_admin_de_plataforma BEFORE INSERT ON membresia_tenant
  FOR EACH ROW EXECUTE FUNCTION public.membresia_sin_admin_de_plataforma();
