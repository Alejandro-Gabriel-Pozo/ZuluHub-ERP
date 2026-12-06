-- 0138_admin_de_plataforma_sin_membresia_nueva: un administrador de plataforma no puede recibir una invitación ni una membresía NUEVA en una empresa (decisión F5; P6 de 0004; hallazgo H1 de la auditoría de invariantes).
-- Hoy la base solo vigila un sentido: no se da de alta ni se reactiva un administrador cuyo email ya tiene membresía (`admin_plataforma_validar`, 0004). El inverso (invitar o dar membresía al email de un administrador)
-- lo chequeaban solo el alta del gerente y su reenvío, en el código: `invitarUsuario` (tipo USUARIO) no, y el rol de la aplicación no puede leer `admin_plataforma`. Así un gerente podía invitar, por error o a propósito, el email de
-- un empleado de Pedernal, que al aceptar quedaba con rol en esa empresa y con acceso a datos de una empresa en marcha (P5).
--
-- SIN SECURITY DEFINER (la única de la base es `contexto_firmado`; lo vigilan `catalogo.test.ts` y otras tres pruebas): los disparadores nuevos corren con los permisos de quien escribe y miran una tabla DERIVADA, no `admin_plataforma`.
-- ADITIVA: una tabla nueva, tres funciones y tres disparadores. No cambia ninguna tabla, columna ni dato existentes; lo ya guardado no se revisa ni se toca (la consulta C-12 de la auditoría lista lo que hubiera quedado).
--  * `huella_de_email_de_admin` (derivada): una fila por administrador ACTIVO con la HUELLA SHA-256 de su email normalizado (`lower(btrim(email))`, la misma expresión de `admin_plataforma_email_ck`), no el email: el rol de la aplicación puede
--    comprobar «¿esta huella es de un administrador?» pero no sacar la lista de emails de la plataforma. La escribe SOLO un disparador de `admin_plataforma` (alta, cambio de email o de `activo`); ningún rol tiene INSERT, UPDATE ni DELETE.
--    Se llena al migrar con los administradores activos de hoy. Lectura: `pedernal_app` (inserta invitaciones de usuario y membresías de empresa) y `pedernal_plataforma` (el ADMIN de plataforma puede emitir una invitación de usuario, 0002; con la condición del actor vigente, como `admin_plataforma`). RLS activa y forzada.
--  * `invitacion` BEFORE INSERT, solo de tipo USUARIO (incluido el reenvío, que crea una nueva): ninguna nace para el email de un administrador activo. Restricción `invitacion_email_de_admin_de_plataforma`. El alta del gerente ya
--    lo chequea el código antes de escribir y no se toca.
--  * `membresia` BEFORE INSERT: la persona de la membresía nueva no puede tener el email de un administrador activo. Es la defensa en la ACEPTACIÓN: una invitación que ya estaba pendiente cuando se dio de alta al administrador no se
--    convierte en membresía. Restricción `membresia_persona_no_es_admin_de_plataforma`. El email sale de la persona, o de la invitación de la membresía si la persona no se ve desde el contexto de quien acepta. LÍMITE: una membresía
--    sin persona visible y sin invitación no se puede comprobar y la deciden las políticas y las claves foráneas (el rol de la aplicación no inserta fuera de su contexto firmado). `membresia_tenant` (solo la escribe la plataforma en el alta) no se toca.
--  * Los errores son 23514 con el nombre de la restricción, como los demás disparadores de identidad; el código los traduce y la pantalla muestra el genérico (no revela que el email es de un administrador).
--  * LÍMITES CONOCIDOS (aceptados: los dos exigen conocer el email): (1) la huella es SHA-256 SIN sal; con el rol de la aplicación se puede comprobar si un email que ya se conoce es de un administrador, pero no se puede listar los
--    emails de la plataforma. (2) Quien invita puede distinguir «invitación emitida» de «rechazo genérico»: un oráculo mínimo de «¿este email es de un administrador?».
--  * Un administrador DADO DE BAJA (`activo = false`) no cuenta: puede recibir invitaciones y membresías. Si se lo reactiva con membresías, ya lo frena `admin_plataforma_validar`.
-- Reversión aparte y revisada: `migraciones/reversiones/0138_revertir_admin_de_plataforma_sin_membresia_nueva.sql` (quita disparadores, funciones y la tabla derivada; no toca datos de negocio).
-- COMPATIBLE HACIA ATRÁS: el código de antes sigue andando (solo gana el rechazo de lo que no debía pasar). DEPENDE de 0002 (identidad), de 0001 (membresia_tenant) y de 0004 (admin_plataforma); se comprueba al empezar.
-- 0138 va antes de 0139 en el árbol; no depende de ella.
-- Probada por `test/integracion/admin-de-plataforma-sin-membresia-nueva-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.admin_plataforma') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.invitacion') IS NULL
     OR to_regclass('public.membresia') IS NULL OR to_regclass('public.membresia_tenant') IS NULL THEN
    RAISE EXCEPTION '0138 necesita las tablas de identidad (0001, 0002) y admin_plataforma (0004) aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.huella_de_email_de_admin') IS NOT NULL THEN
    RAISE EXCEPTION 'huella_de_email_de_admin nace en 0138: ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE huella_de_email_de_admin (
  admin_id uuid NOT NULL CONSTRAINT huella_de_email_de_admin_pkey PRIMARY KEY REFERENCES admin_plataforma (id),
  huella   text NOT NULL CONSTRAINT huella_de_email_de_admin_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
    CONSTRAINT huella_de_email_de_admin_huella_uk UNIQUE
);
ALTER TABLE huella_de_email_de_admin ENABLE ROW LEVEL SECURITY;
ALTER TABLE huella_de_email_de_admin FORCE ROW LEVEL SECURITY;
CREATE POLICY huella_de_email_de_admin_leer ON huella_de_email_de_admin FOR SELECT TO pedernal_app USING (true);
CREATE POLICY huella_de_email_de_admin_plataforma_leer ON huella_de_email_de_admin FOR SELECT TO pedernal_plataforma USING (true);
CREATE POLICY huella_de_email_de_admin_plataforma_con_actor ON huella_de_email_de_admin AS RESTRICTIVE FOR SELECT TO pedernal_plataforma USING ((SELECT plataforma_actor_vigente()));
REVOKE ALL ON huella_de_email_de_admin FROM PUBLIC;
GRANT SELECT ON huella_de_email_de_admin TO pedernal_app, pedernal_plataforma;

-- Los administradores activos de hoy.
INSERT INTO huella_de_email_de_admin (admin_id, huella)
SELECT a.id, encode(sha256(convert_to(lower(btrim(a.email)), 'UTF8')), 'hex') FROM admin_plataforma a WHERE a.activo;

-- La derivada sigue a `admin_plataforma`: alta, cambio de email o de `activo`. Corre con los permisos de quien escribe al administrador (el dueño de la base, que evade la RLS).
CREATE FUNCTION huella_de_email_de_admin_sincronizar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  DELETE FROM public.huella_de_email_de_admin WHERE admin_id = NEW.id;
  IF NEW.activo THEN
    INSERT INTO public.huella_de_email_de_admin (admin_id, huella)
    VALUES (NEW.id, encode(sha256(convert_to(lower(btrim(NEW.email)), 'UTF8')), 'hex'));
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER admin_plataforma_huella AFTER INSERT OR UPDATE OF email, activo ON admin_plataforma
  FOR EACH ROW EXECUTE FUNCTION huella_de_email_de_admin_sincronizar();

CREATE FUNCTION invitacion_sin_email_de_admin() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.huella_de_email_de_admin h
    WHERE h.huella = encode(sha256(convert_to(lower(btrim(NEW.email)), 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'no se puede invitar al email de un administrador de plataforma'
      USING ERRCODE = '23514', CONSTRAINT = 'invitacion_email_de_admin_de_plataforma';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER invitacion_sin_email_de_admin BEFORE INSERT ON invitacion
  FOR EACH ROW WHEN (NEW.tipo = 'USUARIO') EXECUTE FUNCTION invitacion_sin_email_de_admin();

CREATE FUNCTION membresia_sin_admin_de_plataforma() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_email text;
BEGIN
  SELECT p.email INTO v_email FROM public.persona p WHERE p.id = NEW.persona_id;
  -- Quien acepta una invitación puede no ver todavía a la persona: el email de la invitación es el de la persona (clave foránea compuesta de `invitacion`).
  IF v_email IS NULL AND NEW.invitacion_id IS NOT NULL THEN
    SELECT i.email INTO v_email FROM public.invitacion i WHERE i.id = NEW.invitacion_id;
  END IF;
  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.huella_de_email_de_admin h
    WHERE h.huella = encode(sha256(convert_to(lower(btrim(v_email)), 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'un administrador de plataforma no puede tener membresías en ninguna empresa'
      USING ERRCODE = '23514', CONSTRAINT = 'membresia_persona_no_es_admin_de_plataforma';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER membresia_sin_admin_de_plataforma BEFORE INSERT ON membresia
  FOR EACH ROW EXECUTE FUNCTION membresia_sin_admin_de_plataforma();
