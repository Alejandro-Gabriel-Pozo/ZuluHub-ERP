-- 0238_revertir_comprobante_cargado_a_cuenta: quita la marca de los comprobantes cargados a cuenta y sus controles.
-- FRENA (55000) si hay marcas: son deudas asentadas en el libro; no se descartan sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0238_revertir_comprobante_cargado_a_cuenta.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
DECLARE
  v_marcas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.comprobante_cargado_a_cuenta') IS NULL THEN
    RAISE EXCEPTION '0238 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.comprobante_cargado_a_cuenta IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_marcas FROM public.comprobante_cargado_a_cuenta;
  IF v_marcas > 0 THEN
    RAISE EXCEPTION 'hay % comprobantes con deuda asentada: no se revierte sin decisión del dueño', v_marcas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER documento_zz_no_incluido ON public.documento_de_ticket;
DROP FUNCTION public.documento_de_ticket_incluido();
DROP TRIGGER ticket_zz_incluido_no_cambia ON public.ticket;
DROP FUNCTION public.ticket_incluido_no_cambia();
DROP TRIGGER vcvc_zz_sin_cargo_en_cuenta ON public.vinculo_de_cobro_de_venta_cargada;
DROP FUNCTION public.vinculo_sin_cargo_en_cuenta();
DROP TRIGGER comprobante_anulado_con_cargo_vivo ON public.comprobante_de_venta_cargado;
DROP FUNCTION public.cargo_vivo_al_anular();
DROP TABLE public.ticket_de_comprobante_cargado;
DROP TABLE public.comprobante_cargado_a_cuenta;
DROP FUNCTION public.cargo_de_comprobante_cuadra();
DROP FUNCTION public.inclusion_de_ticket_validar();
DROP FUNCTION public.inclusion_de_ticket_solo_se_suelta();
DROP FUNCTION public.cargo_de_comprobante_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0238_comprobante_cargado_a_cuenta.sql';
  END IF;
END
$$;
