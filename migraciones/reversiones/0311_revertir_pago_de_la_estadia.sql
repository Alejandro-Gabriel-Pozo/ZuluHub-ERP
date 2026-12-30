-- Reversión de 0311. FRENA si hay pagos: sin la columna pasarían a contarse como señas (y se podrían facturar otra vez como tales).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cobro_de_reserva' AND column_name = 'tipo') THEN
    RAISE EXCEPTION '0311 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cobro_de_reserva WHERE tipo = 'PAGO') THEN
    RAISE EXCEPTION 'hay pagos de estadías: 0311 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.factura_de_sena') IS NOT NULL THEN
    DROP TRIGGER factura_de_pago ON public.factura_de_sena;
  END IF;
  IF to_regclass('public.sena_descontada') IS NOT NULL THEN
    DROP TRIGGER descuento_de_pago ON public.sena_descontada;
  END IF;
END
$$;
DO $$
BEGIN
  IF to_regclass('public.devolucion_de_cobro_de_reserva') IS NOT NULL THEN
    DROP TRIGGER devolucion_de_a_pago ON public.devolucion_de_cobro_de_reserva;
  END IF;
END
$$;
DROP TRIGGER cobro_de_reserva_tipo ON public.cobro_de_reserva;
DROP FUNCTION public.cobro_de_reserva_poner_tipo();
DROP FUNCTION public.pago_de_estadia_no_es_sena();
ALTER TABLE public.cobro_de_reserva DROP COLUMN tipo;
DELETE FROM public.migracion WHERE nombre = '0311_pago_de_la_estadia.sql';
