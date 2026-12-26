-- 0291_nombre_para_mostrar: el nombre para mostrar de un usuario EN UNA EMPRESA (dueño, 25/12/2026). Va en `membresia` (la persona es global).
--
--  * ADITIVA y compatible hacia atrás: columna opcional; el código anterior no la nombra.
--  * La forma y el largo son los de `src/primitivas/texto/nombre-para-mostrar.ts` (los repite la base; una prueba de integración los compara carácter por carácter).
--  * Escribe solo la aplicación (`UPDATE` de la columna); quién puede lo decide el permiso `usuarios.editar_nombre` en el servidor. El gerente necesita política propia: las de antes lo excluyen
--    (`rol <> 'GERENTE'`). La suya vale solo mientras la transacción marca `app.nombre_del_gerente` (lo hace únicamente el guardado del nombre y la borra al terminar): sin la marca las barreras de
--    antes quedan como estaban. La marca no da autoridad: empresa y persona salen del contexto firmado. Con ella, apagarlo o cambiarle el rol lo sigue rechazando `membresia_validar_cambio`.
--  * Todo cambio deja rastro en la MISMA transacción en `auditoria_empresa` (solo inserción), por un disparador: quién (la persona del contexto firmado), cuándo, valor anterior y nuevo.
--    Sin persona identificada el cambio se rechaza.
--  * Su reversión es un script aparte que falla cerrado SIN borrar si hay nombres cargados: `migraciones/reversiones/0291_revertir_nombre_para_mostrar.sql`. El ejecutor no la aplica.
--  * Se aplica una sola vez.

ALTER TABLE membresia ADD COLUMN nombre_para_mostrar text;
ALTER TABLE membresia ADD CONSTRAINT membresia_nombre_para_mostrar_ck CHECK (
  nombre_para_mostrar IS NULL OR (
    char_length(nombre_para_mostrar) BETWEEN 1 AND 40
    AND nombre_para_mostrar IS NFC NORMALIZED
    AND nombre_para_mostrar ~ '^[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff\u0160\u0161\u0152\u0153\u017d\u017e\u01780-9 .,&''/()+:;"#\u00b0\u00ba\u00aa\u2019\u201c\u201d\u2013\u2014\u00ab\u00bb\u00ae\u2122\-]+$'
    AND nombre_para_mostrar ~ '[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff\u0160\u0161\u0152\u0153\u017d\u017e\u0178]'
    AND nombre_para_mostrar !~ '^[ +\-]| $|  '
  )
);

CREATE FUNCTION membresia_nombre_para_mostrar_auditar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_antes text := NULL;
  v_actor uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_antes := OLD.nombre_para_mostrar;
  END IF;
  IF NEW.nombre_para_mostrar IS NOT DISTINCT FROM v_antes THEN
    RETURN NULL;
  END IF;
  v_actor := public.app_persona_id();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'el nombre para mostrar no se cambia sin una persona identificada'
      USING ERRCODE = '42501', CONSTRAINT = 'membresia_nombre_para_mostrar_sin_autor';
  END IF;
  INSERT INTO public.auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, antes, despues)
  VALUES (NEW.empresa_id, v_actor, 'NOMBRE_PARA_MOSTRAR_CAMBIADO', 'membresia', NEW.persona_id::text,
          jsonb_build_object('nombreParaMostrar', v_antes), jsonb_build_object('nombreParaMostrar', NEW.nombre_para_mostrar));
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION membresia_nombre_para_mostrar_auditar() FROM PUBLIC;

-- Sin lista de columnas: se compara el valor, así ningún camino que la cambie queda sin rastro.
CREATE TRIGGER membresia_nombre_para_mostrar_auditoria AFTER INSERT OR UPDATE ON membresia
  FOR EACH ROW EXECUTE FUNCTION membresia_nombre_para_mostrar_auditar();

GRANT UPDATE (nombre_para_mostrar) ON membresia TO pedernal_app;
CREATE POLICY membresia_app_nombre_del_gerente ON membresia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND activo AND rol = 'GERENTE'
         AND current_setting('app.nombre_del_gerente', true) = 'si')
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND activo AND rol = 'GERENTE'
              AND current_setting('app.nombre_del_gerente', true) = 'si');
