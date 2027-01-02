-- 0483_revertir_lectura_publica_del_alojamiento: quita la lectura pública y el interruptor. FRENA (55000) si algún sitio tiene el alojamiento prendido: es una elección del negocio.
-- A mano, en UNA transacción, con un rol que evada RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita un rol que evada RLS' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname = 'categoria_de_recurso_publico_de_sitio') THEN
    RAISE EXCEPTION '0483 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.sitio_de_empresa IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.sitio_de_empresa WHERE mostrar_alojamiento) THEN
    RAISE EXCEPTION 'hay sitios con el alojamiento prendido: 0483 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;
DROP POLICY IF EXISTS recurso_publico_de_sitio ON recurso;
DROP POLICY IF EXISTS categoria_del_recurso_publico_de_sitio ON categoria_del_recurso;
DROP POLICY IF EXISTS capacidad_de_categoria_publico_de_sitio ON capacidad_de_categoria;
DROP POLICY IF EXISTS categoria_de_recurso_publico_de_sitio ON categoria_de_recurso;
REVOKE SELECT (id, empresa_id, sucursal_id, nombre, encuadre, activa) ON categoria_de_recurso FROM pedernal_publico;
REVOKE SELECT (empresa_id, categoria_id, vigente_desde, plazas) ON capacidad_de_categoria FROM pedernal_publico;
REVOKE SELECT (id, empresa_id, activo_desde, inactivo_desde) ON recurso FROM pedernal_publico;
REVOKE SELECT (empresa_id, recurso_id, categoria_id, vigente_desde) ON categoria_del_recurso FROM pedernal_publico;
ALTER TABLE sitio_de_empresa DROP COLUMN mostrar_alojamiento;
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0483_lectura_publica_del_alojamiento.sql';
  END IF;
END
$$;
