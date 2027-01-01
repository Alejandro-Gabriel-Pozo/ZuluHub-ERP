-- 0441_revertir_cuotas_de_abono: quita las cuotas, sus cobros y los dos controles que 0441 sumó a `abono` y `ticket`. FRENA (55000) si hay alguna cuota: es plata facturada al cliente y no se
-- descarta sin decisión del dueño (avisarle antes de correrla). En UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuota_de_abono') IS NULL THEN
    RAISE EXCEPTION '0441 no está aplicada (cuota_de_abono no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.cuota_de_abono, public.cobro_de_cuota IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.cuota_de_abono) THEN
    RAISE EXCEPTION 'hay cuotas: 0441 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER abono_meses_cobrados ON public.abono;
DROP TRIGGER ticket_cuota_al_anular ON public.ticket;
DROP TABLE public.cobro_de_cuota;
DROP TABLE public.cuota_de_abono;
DROP FUNCTION public.abono_sin_mes_cobrado_afuera();
DROP FUNCTION public.ticket_sin_cuota_cobrada_al_anular();
DROP FUNCTION public.cobro_de_cuota_anulado_con_su_ticket();
DROP FUNCTION public.cobro_de_cuota_validar_alta();
DROP FUNCTION public.cobro_de_cuota_validar_cambio();
DROP FUNCTION public.cuota_de_abono_validar_alta();
DROP FUNCTION public.cuota_de_abono_validar_cambio();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0441_cuotas_de_abono.sql';
  END IF;
END
$$;
