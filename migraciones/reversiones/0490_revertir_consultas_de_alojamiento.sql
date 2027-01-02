-- Reversión de 0490. FRENA (55000) si hay alguna consulta. El rol queda sin privilegios (es del clúster).
DO $reversion$
BEGIN
  IF to_regclass('public.consulta') IS NULL THEN
    RAISE EXCEPTION '0490 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.migracion WHERE nombre = '0491_retencion_por_consulta.sql') THEN
    RAISE EXCEPTION 'primero se revierte 0491' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.consulta, public.limite_de_consulta IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.consulta) THEN
    RAISE EXCEPTION 'hay consultas cargadas: 0490 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  DROP POLICY auditoria_empresa_formulario_alta ON public.auditoria_empresa;
  REVOKE INSERT (empresa_id, accion, entidad, entidad_id) ON public.auditoria_empresa FROM pedernal_formulario;
  DROP TABLE public.limite_de_consulta;
  DROP TABLE public.consulta;
  DROP FUNCTION public.limite_de_consulta_solo_sube();
  DROP FUNCTION public.consulta_validar();
  DROP POLICY empresa_formulario_leer ON public.empresa;
  DROP POLICY tenant_formulario_leer ON public.tenant;
  REVOKE SELECT (id, tenant_id, estado) ON public.empresa FROM pedernal_formulario;
  REVOKE SELECT (id, estado) ON public.tenant FROM pedernal_formulario;
  REVOKE EXECUTE ON FUNCTION contexto_firmado(), app_empresa_id(), app_persona_id(), texto_de_catalogo_valido(text, integer), empresa_operable(uuid) FROM pedernal_formulario;
  REVOKE USAGE ON SCHEMA public FROM pedernal_formulario;
  DELETE FROM public.migracion WHERE nombre = '0490_consultas_de_alojamiento.sql';
END
$reversion$;
