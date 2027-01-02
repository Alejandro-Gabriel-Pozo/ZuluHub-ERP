-- 0482_revertir_lectura_publica_del_sitio: quita las políticas y el GRANT públicos del sitio (sin pérdida de datos). A mano, en UNA transacción.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname='sitio_de_empresa_publico_de_sitio') THEN
    RAISE EXCEPTION '0482 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;
DROP POLICY IF EXISTS sitio_de_empresa_publico_de_sitio ON sitio_de_empresa;
DROP POLICY IF EXISTS empresa_publico_de_sitio ON empresa;
DROP POLICY IF EXISTS tenant_publico_de_sitio ON tenant;
DROP POLICY IF EXISTS modulo_de_empresa_publico_de_sitio ON modulo_de_empresa;
DROP POLICY IF EXISTS plan_de_tenant_publico_de_sitio ON plan_de_tenant;
DROP POLICY IF EXISTS version_de_plan_publico_de_sitio ON version_de_plan;
DROP POLICY IF EXISTS ajuste_de_perilla_publico_de_sitio ON ajuste_de_perilla;
DROP POLICY IF EXISTS portal_tarjeta_publico_de_sitio ON portal_tarjeta;
DROP POLICY IF EXISTS sucursal_publico_de_sitio ON sucursal;
DROP POLICY IF EXISTS vidriera_publica_publico_de_sitio ON vidriera_publica;
DROP POLICY IF EXISTS cuenta_de_imagen_publico_de_sitio ON cuenta_de_imagen_declarada;
REVOKE SELECT (empresa_id, titulo, titulo_de_sucursales, texto) ON sitio_de_empresa FROM pedernal_publico;
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0482_lectura_publica_del_sitio.sql';
  END IF;
END
$$;
