-- 0366_revertir_nota_total_de_sena_que_cubre_todo. FRENA (55000) si hay notas de crédito sobre la factura de una seña usada en una facturación sin comprobante: con la regla anterior quedarían como válidas
-- facturaciones que ya se liberaron. Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000).
--
--     BEGIN;
--     \i migraciones/reversiones/0366_revertir_nota_total_de_sena_que_cubre_todo.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  -- Se mira la función y no el registro: así también frena si ya se bajó 0303.
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'nota_de_sena_validar_alta' AND prosrc ~ '0366:') THEN
    RAISE EXCEPTION '0366 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.comprobante, public.facturacion_de_estadia, public.factura_de_sena, public.sena_descontada IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (
    SELECT 1 FROM public.sena_descontada d
      JOIN public.facturacion_de_estadia f ON f.id = d.facturacion_id AND f.empresa_id = d.empresa_id AND f.comprobante_id IS NULL
      JOIN public.factura_de_sena s ON s.cobro_id = d.cobro_id AND s.empresa_id = d.empresa_id
      JOIN public.comprobante n ON n.comprobante_asociado_id = s.comprobante_id AND n.empresa_id = s.empresa_id
       AND n.clase = 'NOTA_CREDITO' AND n.estado NOT IN ('RECHAZADO', 'DESCARTADO')
  ) THEN
    RAISE EXCEPTION 'hay notas de crédito sobre señas de facturaciones sin comprobante: 0366 no se revierte' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.nota_de_sena_validar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_sena public.factura_de_sena%ROWTYPE;
  v_total numeric;
  v_notas numeric;
BEGIN
  SELECT * INTO v_sena FROM public.factura_de_sena f WHERE f.empresa_id = NEW.empresa_id AND f.comprobante_id = NEW.comprobante_asociado_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'acreditar una factura de seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'nota_de_sena_aislamiento';
  END IF;
  PERFORM 1 FROM public.estadia e WHERE e.id = v_sena.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  SELECT c.total INTO v_total FROM public.comprobante c WHERE c.id = v_sena.comprobante_id AND c.empresa_id = NEW.empresa_id;
  SELECT COALESCE(sum(n.total), 0) INTO v_notas FROM public.comprobante n
   WHERE n.empresa_id = NEW.empresa_id AND n.comprobante_asociado_id = v_sena.comprobante_id AND n.clase = 'NOTA_CREDITO' AND n.estado NOT IN ('RECHAZADO', 'DESCARTADO');
  IF v_notas + NEW.total > v_total - public.sena_descontada_vigente(NEW.empresa_id, v_sena.cobro_id) THEN
    RAISE EXCEPTION 'la nota no puede llevarse seña que ya descontó una factura' USING ERRCODE = '23514', CONSTRAINT = 'nota_de_sena_hasta_lo_no_descontado';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.facturacion_de_estadia_sigue_valiendo(p_empresa uuid, p_facturacion uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN f.comprobante_id IS NOT NULL THEN public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
    ELSE NOT EXISTS (
      SELECT 1 FROM public.sena_descontada d
       WHERE d.empresa_id = f.empresa_id AND d.facturacion_id = f.id
         AND NOT EXISTS (
           SELECT 1 FROM public.factura_de_sena s
            WHERE s.empresa_id = d.empresa_id AND s.cobro_id = d.cobro_id AND public.factura_de_estadia_sigue_valiendo(s.empresa_id, s.comprobante_id)))
    END
    FROM public.facturacion_de_estadia f
   WHERE f.empresa_id = p_empresa AND f.id = p_facturacion
$function$
;

DELETE FROM public.migracion WHERE nombre = '0366_nota_total_de_sena_que_cubre_todo.sql';
