-- 0322_la_empresa_enciende_el_cobro_de_senas: el gerente enciende y apaga el «Cobro de señas» de su empresa desde la configuración (DEC-RES-137; acta A-112 punto 1).
-- ADITIVA: un permiso de alta y una política. No cambia ninguna tabla ni ningún dato.
--
--  * La aplicación solo puede AGREGAR un ajuste de SU empresa, de la perilla `cobro_de_senas`, encendida o apagada, desde ya, a nombre de la persona del contexto. Nada más de la tabla de la plataforma:
--    ni otra perilla, ni otra empresa, ni todo el tenant, ni a futuro, ni «lo del plan».
--  * Sigue siendo de solo alta: cada cambio es una fila, con quién y cuándo. El número correlativo y su índice único ya impiden dos cambios pisados.
--  * Una pantalla de configuración que sume otra perilla amplía la lista de esta política con su propia migración.
--  * Reversión: `migraciones/reversiones/0322_revertir_la_empresa_enciende_el_cobro_de_senas.sql`. FRENA (55000) si alguna empresa ya lo cambió.

DO $$
BEGIN
  IF to_regclass('public.politica_de_cancelacion') IS NULL THEN
    RAISE EXCEPTION '0322 requiere 0313 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT INSERT (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por) ON ajuste_de_perilla TO pedernal_app;

CREATE POLICY ajuste_de_perilla_app_alta ON ajuste_de_perilla FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id())
    AND empresa_operable(empresa_id)
    AND tenant_id = (SELECT tenant_de_empresa((SELECT app_empresa_id())))
    AND perilla = 'cobro_de_senas'
    AND valor IN ('0', '1')
    AND NOT reemplaza_programada
    AND vigente_desde = now()
    AND asignado_por = (SELECT app_persona_id())::text
  );
