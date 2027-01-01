-- 0366_nota_total_de_sena_que_cubre_todo: una facturación de estadía cubierta entera por señas (sin comprobante) se puede deshacer con la nota de crédito TOTAL de la factura de la seña (DEC-FIS-159).
--  * `nota_de_sena_validar_alta`: la nota que completa el total pasa si nada de lo descontado está en una factura de estadía vigente. Parcial: se sigue rechazando.
--  * `facturacion_de_estadia_sigue_valiendo`: una facturación sin comprobante solo se sostiene con las facturas de seña que existían al hacerla: volver a facturar la seña no la revive.
--  * No toca datos ni tablas. Reversión: `migraciones/reversiones/0366_revertir_nota_total_de_sena_que_cubre_todo.sql`.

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
  IF v_notas + NEW.total > v_total - public.sena_descontada_vigente(NEW.empresa_id, v_sena.cobro_id)
     -- 0366: la nota que completa el total pasa cuando todo lo descontado está en facturaciones sin comprobante (al autorizarse, se liberan solas).
     AND NOT (v_notas + NEW.total = v_total AND NOT EXISTS (
       SELECT 1 FROM public.sena_descontada d
         JOIN public.facturacion_de_estadia f ON f.id = d.facturacion_id AND f.empresa_id = d.empresa_id
        WHERE d.empresa_id = NEW.empresa_id AND d.cobro_id = v_sena.cobro_id AND f.comprobante_id IS NOT NULL
          AND public.facturacion_de_estadia_sigue_valiendo(d.empresa_id, d.facturacion_id))) THEN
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
            WHERE s.empresa_id = d.empresa_id AND s.cobro_id = d.cobro_id AND public.factura_de_estadia_sigue_valiendo(s.empresa_id, s.comprobante_id)
              -- 0366: solo las facturas de seña que ya existían: volver a facturar la seña no revive una facturación liberada.
              AND s.creado_en <= f.creado_en))
    END
    FROM public.facturacion_de_estadia f
   WHERE f.empresa_id = p_empresa AND f.id = p_facturacion
$function$
;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('nota_de_sena_validar_alta', 'facturacion_de_estadia_sigue_valiendo') AND p.prosrc ~ '0366:') <> 2 THEN
    RAISE EXCEPTION '0366: las funciones no quedaron redefinidas' USING ERRCODE = '55000';
  END IF;
END
$$;
