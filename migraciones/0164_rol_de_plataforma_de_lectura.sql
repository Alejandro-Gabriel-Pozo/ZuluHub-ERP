-- 0164_rol_de_plataforma_de_lectura: un rol de base de SOLO LECTURA para la consola de plataforma de un cliente con base propia
-- (`pedernal_plataforma_lectura`). Decisión del dueño (10/12/2026): «Sí a la consola de HDN, solo lectura primero».
-- EL NÚMERO 0164 ES PROVISORIO: se renumera al integrar si otra migración entra antes.
--
-- Reglas (las de 0088):
--  * ADITIVA: crea un rol, concesiones y políticas. No modifica ni quita nada de `pedernal_plataforma` ni de ningún otro rol.
--    Reversión aparte y revisada: `migraciones/reversiones/0164_revertir_rol_de_plataforma_de_lectura.sql`.
--  * REPETIBLE: el rol se crea solo si falta; las concesiones repetidas no cambian nada; cada política se crea solo si falta.
--  * SIN LOGIN al nacer, sin contraseña, sin cadenas de conexión: el login lo da `cargar-entorno-consola-de-cliente.yml`, nunca esta migración.
--  * SOLO SELECT: ningún INSERT, UPDATE, DELETE, TRUNCATE ni REFERENCES, ni EXECUTE de más. Lo comprueba el final de este archivo.
--  * Lee SOLO lo que hoy lee `pedernal_plataforma` (se copia del catálogo), MENOS las exclusiones declaradas acá.
--  * DEPENDE de 0001 (`contexto_firmado()`) y 0004 (el rol `pedernal_plataforma` y las funciones del actor); se comprueba al empezar.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_plataforma')
     OR to_regprocedure('public.plataforma_actor_vigente()') IS NULL
     OR to_regprocedure('public.app_actor_plataforma()') IS NULL
     OR to_regprocedure('public.admin_plataforma_con_rol(text[])') IS NULL
     OR to_regprocedure('public.contexto_firmado()') IS NULL THEN
    RAISE EXCEPTION '0164 requiere 0001 y 0004 aplicadas antes (falta el rol pedernal_plataforma o las funciones del actor)'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El rol (a nivel de clúster: se crea solo si falta). Atributos y topes de 0004/0088 + SOLO LECTURA por defecto.
-- ---------------------------------------------------------------------------------------------
DO $$
DECLARE
  r constant text := 'pedernal_plataforma_lectura';
  ajenas text;
  topes constant text[] := ARRAY[
    'statement_timeout=30s', 'idle_in_transaction_session_timeout=60s', 'lock_timeout=15s',
    'default_transaction_read_only=on'
  ];
  tope text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
    EXECUTE format(
      'CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT',
      r
    );
  END IF;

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

  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM %I', current_database(), r);
END
$$;

-- ---------------------------------------------------------------------------------------------
-- SELECT por columna: lo que hoy lee `pedernal_plataforma` (tabla entera o por columna) menos las exclusiones declaradas.
-- ---------------------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO pedernal_plataforma_lectura;

DO $$
DECLARE
  origen constant text := 'pedernal_plataforma';
  destino constant text := 'pedernal_plataforma_lectura';
  -- Exclusiones: lo que la consola no usa (FICHA-HDN-1b §2). Agregar una es otra migración aditiva.
  tablas_excluidas constant text[] := ARRAY['emisor', 'serie_comprobante'];
  columnas_excluidas constant text[] := ARRAY['invitacion.token_hash', 'solicitud_de_alta.telefono'];
  t record;
BEGIN
  FOR t IN
    SELECT c.oid AS oid, c.relname AS tabla,
           string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) AS columnas
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE c.relkind IN ('r', 'p')
       AND c.relname <> ALL (tablas_excluidas)
       AND (c.relname || '.' || a.attname) <> ALL (columnas_excluidas)
       AND has_column_privilege(origen, c.oid, a.attnum, 'SELECT')
     GROUP BY c.oid, c.relname
  LOOP
    EXECUTE format('GRANT SELECT (%s) ON public.%I TO %I', t.columnas, t.tabla, destino);
  END LOOP;
END
$$;

-- `migracion`: MEDIDO por Padre (10/12): `pedernal_plataforma` NO la lee, así que el bloque de arriba no la copia. La consola necesita
-- saber si la base está al día (guarda «En mantenimiento»): solo la columna `nombre`, igual que `pedernal_app` (0013). NUNCA `checksum`.
-- `migracion` no tiene RLS ni políticas: no hay nada que copiar.
GRANT SELECT (nombre) ON public.migracion TO pedernal_plataforma_lectura;

-- ---------------------------------------------------------------------------------------------
-- RLS: las tablas ya la tienen activa y FORZADA. Se copian, SOLO para SELECT, las políticas que hoy aplican a
-- `pedernal_plataforma` (las permisivas y las RESTRICTIVAS con `plataforma_actor_vigente()`), con nombre propio.
-- ---------------------------------------------------------------------------------------------
-- Funciones del actor (MEDIDO por Padre, 10/12, segunda vuelta): 4 EXECUTE.
--  * `plataforma_actor_vigente()` (36 políticas) NO es SECURITY DEFINER: corre con los derechos de quien llama y su cuerpo llama a
--    `admin_plataforma_con_rol(ARRAY['ADMIN','SOPORTE'])` (ACL: dueño y `pedernal_plataforma`, sin PUBLIC; tampoco es SECURITY DEFINER).
--    Sin EXECUTE sobre esta última, el rol de lectura recibe «permission denied» en esas 36 políticas.
--  * `app_actor_plataforma()` (2 políticas de SELECT: `admin_plataforma_plataforma_leer` e `idempotencia_plataforma_leer`).
--  * `contexto_firmado()` (SECURITY DEFINER, no ejecutable por PUBLIC): para que la consola pueda ESTABLECER el actor. No escribe nada
--    (lee `contexto_clave` con derechos del dueño y compara `session_user` con el login): convive con `default_transaction_read_only`.
-- Es la ÚNICA SECURITY DEFINER que el rol puede ejecutar (se comprueba al final).
GRANT EXECUTE ON FUNCTION
  public.plataforma_actor_vigente(),
  public.app_actor_plataforma(),
  public.admin_plataforma_con_rol(text[]),
  public.contexto_firmado()
  TO pedernal_plataforma_lectura;

DO $$
DECLARE
  p record;
  nombre text;
BEGIN
  FOR p IN
    SELECT pol.tablename, pol.policyname, pol.permissive, pol.qual
      FROM pg_policies pol
     WHERE pol.schemaname = 'public'
       AND 'pedernal_plataforma' = ANY (pol.roles)
       AND pol.cmd IN ('SELECT', 'ALL')
       AND pol.qual IS NOT NULL
       AND EXISTS (
         SELECT 1
           FROM pg_class c
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
          WHERE c.relnamespace = 'public'::regnamespace AND c.relname = pol.tablename AND c.relkind IN ('r', 'p')
            AND has_column_privilege('pedernal_plataforma_lectura', c.oid, a.attnum, 'SELECT')
       )
  LOOP
    nombre := 'lectura_' || p.policyname;
    -- Un nombre truncado podría chocar con otro y dejar sin copiar una política RESTRICTIVA (más acceso, no menos): se corta.
    IF length(nombre) > 63 THEN
      RAISE EXCEPTION 'el nombre de la política copiada de % en % supera los 63 caracteres: acortar el nombre antes de migrar', p.policyname, p.tablename
        USING ERRCODE = '55000';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = p.tablename AND policyname = nombre
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS %s FOR SELECT TO pedernal_plataforma_lectura USING (%s)',
        nombre, p.tablename, p.permissive, p.qual
      );
    END IF;
  END LOOP;

  -- Cada política de lectura del rol de escritura sobre una tabla legible tiene que tener su copia (mismo tipo y misma condición):
  -- una copia que falta, en una RESTRICTIVE, sería más acceso y no menos.
  IF EXISTS (
    SELECT 1
      FROM pg_policies pol
     WHERE pol.schemaname = 'public'
       AND 'pedernal_plataforma' = ANY (pol.roles)
       AND pol.cmd IN ('SELECT', 'ALL')
       AND pol.qual IS NOT NULL
       AND EXISTS (
         SELECT 1
           FROM pg_class c
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
          WHERE c.relnamespace = 'public'::regnamespace AND c.relname = pol.tablename AND c.relkind IN ('r', 'p')
            AND has_column_privilege('pedernal_plataforma_lectura', c.oid, a.attnum, 'SELECT')
       )
       AND NOT EXISTS (
         SELECT 1 FROM pg_policies copia
          WHERE copia.schemaname = 'public' AND copia.tablename = pol.tablename
            AND copia.policyname = 'lectura_' || pol.policyname
            AND copia.roles = ARRAY['pedernal_plataforma_lectura']::name[]
            AND copia.cmd = 'SELECT' AND copia.permissive = pol.permissive AND copia.qual = pol.qual
       )
  ) THEN
    RAISE EXCEPTION 'una política de lectura de pedernal_plataforma no quedó copiada tal cual para pedernal_plataforma_lectura' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- Comprobación final (falla cerrado): el rol NO puede nada que no sea SELECT ni ve lo excluido. (El LOGIN no se comprueba acá: esta migración
-- nunca lo da, y después lo da el workflow; mirarlo haría que repetirla, o migrar otra base del mismo clúster, fallara apenas el rol entra.)
-- ---------------------------------------------------------------------------------------------
DO $$
DECLARE
  destino constant text := 'pedernal_plataforma_lectura';
BEGIN
  IF EXISTS (
       SELECT 1
         FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND has_table_privilege(destino, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
     )
     OR EXISTS (
       SELECT 1
         FROM pg_class c
         JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND (has_column_privilege(destino, c.oid, a.attnum, 'INSERT')
               OR has_column_privilege(destino, c.oid, a.attnum, 'UPDATE')
               OR has_column_privilege(destino, c.oid, a.attnum, 'REFERENCES'))
     ) THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura tiene un privilegio que no es SELECT' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.invitacion') IS NOT NULL
     AND has_column_privilege(destino, 'public.invitacion', 'token_hash', 'SELECT') THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura puede leer invitacion.token_hash' USING ERRCODE = '55000';
  END IF;
  IF NOT has_column_privilege(destino, 'public.migracion', 'nombre', 'SELECT')
     OR has_column_privilege(destino, 'public.migracion', 'checksum', 'SELECT') THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura tiene que leer migracion.nombre y nunca migracion.checksum' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.emisor') IS NOT NULL AND has_table_privilege(destino, 'public.emisor', 'SELECT') THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura puede leer emisor' USING ERRCODE = '55000';
  END IF;
  -- Ninguna función SECURITY DEFINER ejecutable salvo `contexto_firmado()`: una SECDEF corre con los privilegios de su dueño.
  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
     WHERE p.prosecdef
       AND p.proname <> 'contexto_firmado'
       AND has_function_privilege(destino, p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura puede ejecutar una función SECURITY DEFINER que no es contexto_firmado()' USING ERRCODE = '55000';
  END IF;
  -- Cada función de `public` que nombre el `qual` de una política copiada tiene que ser ejecutable por el rol: si no, la consola
  -- quedaría sin leer sin que nadie lo vea. (No ve las funciones llamadas DENTRO de otras: esas van concedidas arriba a mano.)
  IF EXISTS (
    SELECT 1
      FROM pg_policies pol
      JOIN pg_proc p ON pol.qual ~ ('\m' || p.proname || '\s*\(')
      JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
     WHERE pol.schemaname = 'public'
       AND destino = ANY (pol.roles)
       AND NOT has_function_privilege(destino, p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'una política copiada nombra una función de public que pedernal_plataforma_lectura no puede ejecutar' USING ERRCODE = '55000';
  END IF;
  IF has_schema_privilege(destino, 'public', 'CREATE') THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura puede crear objetos en public' USING ERRCODE = '55000';
  END IF;
  IF NOT has_function_privilege(destino, 'public.contexto_firmado()', 'EXECUTE') THEN
    RAISE EXCEPTION 'pedernal_plataforma_lectura no puede ejecutar contexto_firmado(): la consola no podría establecer el actor' USING ERRCODE = '55000';
  END IF;
END
$$;
