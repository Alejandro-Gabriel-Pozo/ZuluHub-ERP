-- 0482_lectura_publica_del_sitio: lo que `pedernal_publico` lee para servir el sitio de UNA empresa. Solo SELECT. ADITIVA: un GRANT por columna nuevo (sitio_de_empresa) y políticas.
-- Dos variables, fijadas por la lectura pública dentro de su transacción a partir del DUEÑO del host (nunca del navegador): `app.empresa_del_sitio` y, tras leer la empresa,
-- `app.tenant_del_sitio`. Sin ellas, cero filas. Comparación por texto (un valor mal formado da cero filas). Ninguna política consulta tablas con políticas de vuelta: sin ciclos.
DO $$
BEGIN
  IF to_regclass('public.sitio_de_empresa') IS NULL OR to_regclass('public.portal_tarjeta') IS NULL OR to_regclass('public.vidriera_publica') IS NULL THEN
    RAISE EXCEPTION '0482 requiere 0078, 0365 y 0481 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_publico') THEN
    RAISE EXCEPTION '0482 requiere el rol pedernal_publico (0007)' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT SELECT (empresa_id, titulo, titulo_de_sucursales, texto) ON sitio_de_empresa TO pedernal_publico;

CREATE POLICY sitio_de_empresa_publico_de_sitio ON sitio_de_empresa FOR SELECT TO pedernal_publico
  USING (publicado AND empresa_id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY empresa_publico_de_sitio ON empresa FOR SELECT TO pedernal_publico
  USING (id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY tenant_publico_de_sitio ON tenant FOR SELECT TO pedernal_publico
  USING (id::text = current_setting('app.tenant_del_sitio', true));

-- Módulo y plan (las mismas columnas de 0050).
CREATE POLICY modulo_de_empresa_publico_de_sitio ON modulo_de_empresa FOR SELECT TO pedernal_publico
  USING (empresa_id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY plan_de_tenant_publico_de_sitio ON plan_de_tenant FOR SELECT TO pedernal_publico
  USING (tenant_id::text = current_setting('app.tenant_del_sitio', true));
CREATE POLICY version_de_plan_publico_de_sitio ON version_de_plan FOR SELECT TO pedernal_publico
  USING (EXISTS (
    SELECT 1 FROM public.plan_de_tenant a
     WHERE a.version_de_plan_id = version_de_plan.id AND a.tenant_id::text = current_setting('app.tenant_del_sitio', true)
  ));
CREATE POLICY ajuste_de_perilla_publico_de_sitio ON ajuste_de_perilla FOR SELECT TO pedernal_publico
  USING (tenant_id::text = current_setting('app.tenant_del_sitio', true)
         AND (empresa_id IS NULL OR empresa_id::text = current_setting('app.empresa_del_sitio', true)));

-- La grilla: tarjetas VISIBLES del portal de esa empresa, sus sucursales abiertas, sus cartas EN LÍNEA y sus cuentas de imagen activas (columnas ya otorgadas).
CREATE POLICY portal_tarjeta_publico_de_sitio ON portal_tarjeta FOR SELECT TO pedernal_publico
  USING (visible AND empresa_id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY sucursal_publico_de_sitio ON sucursal FOR SELECT TO pedernal_publico
  USING (activa AND empresa_id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY vidriera_publica_publico_de_sitio ON vidriera_publica FOR SELECT TO pedernal_publico
  USING (estado = 'EN_LINEA' AND empresa_id::text = current_setting('app.empresa_del_sitio', true));
CREATE POLICY cuenta_de_imagen_publico_de_sitio ON cuenta_de_imagen_declarada FOR SELECT TO pedernal_publico
  USING (estado = 'ACTIVA' AND empresa_id::text = current_setting('app.empresa_del_sitio', true));
