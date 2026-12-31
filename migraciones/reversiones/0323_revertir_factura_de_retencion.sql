-- Reversión de 0323. FRENA si hay facturas de retención: sin ellas no se sabría qué penalidad ya se facturó. Se puede repetir.
-- Todo en UN bloque: se bloquea ANTES de contar, así una factura que se está guardando termina primero (y se ve) o espera y ya no entra.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_de_retencion') IS NOT NULL THEN
    LOCK TABLE public.comprobante, public.factura_de_retencion IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.factura_de_retencion) OR EXISTS (SELECT 1 FROM public.comprobante WHERE origen_tipo = 'RETENCION_DE_SENA') THEN
      RAISE EXCEPTION 'hay penalidades facturadas: 0323 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TRIGGER factura_de_sena_con_retencion ON public.factura_de_sena;
    DROP TRIGGER anulacion_de_resolucion_de_sena_facturada ON public.anulacion_de_resolucion_de_sena;
    DROP TABLE public.factura_de_retencion;
    ALTER TABLE public.comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
    ALTER TABLE public.comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
      ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'ESTADIA', 'REEMISION_DE_ESTADIA',
       'SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA'));
  END IF;
  DROP FUNCTION IF EXISTS public.factura_de_retencion_validar_alta(), public.anulacion_de_retencion_facturada(), public.sena_con_retencion_facturada();
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0323: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0323_factura_de_retencion.sql';
END
$$;
