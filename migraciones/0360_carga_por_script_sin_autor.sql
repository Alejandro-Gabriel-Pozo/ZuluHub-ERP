-- 0360_carga_por_script_sin_autor: lo que carga un script NO figura como hecho por una persona (dueño, 29/12/2026: antes de cargar datos del hotel, porque después no se corrige).
--
--  * La condición se escribe en cada disparador (`WHEN`) y en la política, sin función propia: las funciones nacen sin permiso de ejecución y cada rol que inserta necesitaría el suyo.
--  * Quién es «un script» lo decide la BASE, no la aplicación: la sesión entra con el login efímero de la carga (`carga_tmp_` y 16 dígitos hexadecimales, `rol-efimero-de-carga.ts`), que es `session_user`.
--    La aplicación web entra con `pedernal_app` y no puede hacerse pasar por una carga.
--  * El actor es el de sistema que ya existe (`auditoria_empresa.actor_persona_id` NULL). Quién, cuándo y qué: `despues._origen` = CARGA_POR_SCRIPT, `despues._corrida` = el login de esa corrida,
--    más `creado_en`, `accion` y `entidad`, como siempre.
--  * Las columnas «quién» de lo que escriben las cargas quedan vacías. La persona del contexto sigue firmando para los permisos y el aislamiento: eso no cambia.
--  * ADITIVA y compatible hacia atrás: no toca filas existentes. Lo ya cargado queda como está.
--  * Su reversión es un script aparte: `migraciones/reversiones/0360_revertir_carga_por_script_sin_autor.sql`. El ejecutor no la aplica.
--  * Se aplica una sola vez.

CREATE FUNCTION auditoria_de_carga_sin_autor() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  NEW.actor_persona_id := NULL;
  NEW.despues := coalesce(NEW.despues, '{}'::jsonb) || jsonb_build_object('_origen', 'CARGA_POR_SCRIPT', '_corrida', session_user::text);
  RETURN NEW;
END
$$;

CREATE TRIGGER zz_auditoria_de_carga_sin_autor BEFORE INSERT ON auditoria_empresa
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION auditoria_de_carga_sin_autor();

-- La política de alta pedía que el actor fuera la persona del contexto. Para una carga, y solo para ella, el actor va vacío.
ALTER POLICY auditoria_empresa_app_alta ON auditoria_empresa WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (
    actor_persona_id IS NOT DISTINCT FROM (SELECT app_persona_id())
    OR (actor_persona_id IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  )
);

-- Lo mismo en las políticas de alta de cada tabla: la columna «quién» es la persona del contexto, o vacía si es una carga.
ALTER POLICY producto_app_alta ON producto WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (creado_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (creado_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
);
ALTER POLICY version_de_opcion_app_alta ON version_de_opcion WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (cargada_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (cargada_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
);
ALTER POLICY precio_de_venta_app_alta ON precio_de_venta WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (cargado_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (cargado_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
);
ALTER POLICY familia_de_producto_app_alta ON familia_de_producto WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (creado_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (creado_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
);
ALTER POLICY miembro_de_familia_app_alta ON miembro_de_familia WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (agregado_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (agregado_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
  AND quitado_en IS NULL
);
ALTER POLICY ficha_de_opcion_app_alta ON ficha_de_opcion WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND (creado_por IS NOT DISTINCT FROM (SELECT app_persona_id()) OR (creado_por IS NULL AND session_user::text ~ '^carga_tmp_[0-9a-f]{16}$'))
);

-- Vacía las columnas «quién» que reciba como argumentos cuando escribe una carga. El nombre `zz_` la hace correr después de las demás validaciones de la fila.
CREATE FUNCTION sin_autor_en_carga() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  columna text;
BEGIN
  FOREACH columna IN ARRAY TG_ARGV LOOP
    NEW := jsonb_populate_record(NEW, jsonb_build_object(columna, NULL));
  END LOOP;
  RETURN NEW;
END
$$;

CREATE TRIGGER zz_producto_sin_autor_en_carga BEFORE INSERT ON producto
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('creado_por');
CREATE TRIGGER zz_precio_de_venta_sin_autor_en_carga BEFORE INSERT ON precio_de_venta
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('cargado_por');
CREATE TRIGGER zz_familia_de_producto_sin_autor_en_carga BEFORE INSERT ON familia_de_producto
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('creado_por');
CREATE TRIGGER zz_miembro_de_familia_sin_autor_en_carga BEFORE INSERT ON miembro_de_familia
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('agregado_por');
CREATE TRIGGER zz_ficha_de_opcion_sin_autor_en_carga BEFORE INSERT ON ficha_de_opcion
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('creado_por');
CREATE TRIGGER zz_version_de_opcion_sin_autor_en_carga BEFORE INSERT ON version_de_opcion
  FOR EACH ROW WHEN (session_user::text ~ '^carga_tmp_[0-9a-f]{16}$')
  EXECUTE FUNCTION sin_autor_en_carga('cargada_por');
