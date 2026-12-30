-- Reversión de 0322. FRENA si alguna empresa ya encendió o apagó el cobro desde la aplicación: sus filas quedarían sin quién las pueda cambiar y el dueño decide antes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ajuste_de_perilla a JOIN persona p ON p.id::text = a.asignado_por) THEN
    RAISE EXCEPTION 'hay cambios hechos por empresas: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY ajuste_de_perilla_app_alta ON ajuste_de_perilla;
REVOKE INSERT (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por) ON ajuste_de_perilla FROM pedernal_app;
