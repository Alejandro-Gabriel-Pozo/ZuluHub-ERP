-- 0425_alta_de_profesionales: la aplicación puede cargar un profesional (recurso por franja + su fila de agenda). ADITIVA: solo permisos y políticas; ninguna fila cambia.
--  * Un recurso FRANJA no llega al COMMIT sin su fila de agenda (`recurso_con_clase`, 0420) y una habitación no llega sin su tipo (`recurso_con_tipo`): el permiso de `modelo` no abre otra cosa.
--  * La aplicación carga solo clase PROFESIONAL (la de MESA la suma 0431 encima, con su columna y su política). Nadie recibe DELETE. Las habitaciones se siguen cargando sin nombrar `modelo`.
--  Reversión: migraciones/reversiones/0425_revertir_alta_de_profesionales.sql (quita permisos y políticas; los datos quedan).
DO $$
BEGIN
  IF to_regclass('public.recurso_de_agenda') IS NULL THEN
    RAISE EXCEPTION '0425 requiere 0420 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT INSERT (modelo) ON public.recurso TO pedernal_app;
GRANT INSERT (recurso_id, empresa_id, sucursal_id, clase, persona_id, creado_por, dado_de_alta_en) ON public.recurso_de_agenda TO pedernal_app;
GRANT UPDATE (persona_id) ON public.recurso_de_agenda TO pedernal_app;
CREATE POLICY recurso_de_agenda_app_alta ON public.recurso_de_agenda FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clase = 'PROFESIONAL');
CREATE POLICY recurso_de_agenda_app_cambiar ON public.recurso_de_agenda FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clase = 'PROFESIONAL')
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clase = 'PROFESIONAL');
