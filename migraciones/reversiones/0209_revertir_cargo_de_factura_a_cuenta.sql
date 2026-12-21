-- 0209_revertir_cargo_de_factura_a_cuenta: deja la base como estaba con 0208. FRENA (55000) si hay filas en `factura_cargada_a_cuenta` o asientos de la clase `CARGO_DE_FACTURA_A_CUENTA`: son registros de lo que se asentó en
-- la cuenta de un cliente, y no se descartan sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones no la aplica.
-- Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0209_revertir_cargo_de_factura_a_cuenta.sql
--     COMMIT;
--
-- No usa CASCADE. El catálogo de clases es de solo inserción: su disparador se apaga solo para este borrado y se vuelve a encender. Borra solo la fila de 0209 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
  v_asientos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_cargada_a_cuenta') IS NULL THEN
    RAISE EXCEPTION '0209 no está aplicada (factura_cargada_a_cuenta no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.factura_cargada_a_cuenta;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay facturas cargadas a cuentas de clientes (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_asientos FROM public.asiento_de_saldo WHERE sentido = 'A_COBRAR' AND clase = 'CARGO_DE_FACTURA_A_CUENTA';
  IF v_asientos > 0 THEN
    RAISE EXCEPTION 'hay % asientos de CARGO_DE_FACTURA_A_CUENTA: no se revierte; resolverlos a mano antes', v_asientos USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'nota_de_credito_aplicada_a_cuenta' AND column_name = 'factura_id') THEN
    RAISE EXCEPTION '0210 (nota sobre factura cargada) está aplicada y depende de 0209: revertila primero' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS factura_cargada_validar ON public.factura_cargada_a_cuenta;
DROP TRIGGER IF EXISTS factura_cargada_solo_insercion ON public.factura_cargada_a_cuenta;
DROP TRIGGER IF EXISTS factura_cargada_sin_truncate ON public.factura_cargada_a_cuenta;
DROP TABLE public.factura_cargada_a_cuenta;
DROP FUNCTION public.factura_cargada_validar();

ALTER TABLE public.clase_de_asiento DISABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.clase_de_asiento WHERE sentido = 'A_COBRAR' AND clase = 'CARGO_DE_FACTURA_A_CUENTA';
ALTER TABLE public.clase_de_asiento ENABLE TRIGGER clase_de_asiento_solo_insercion;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0209_cargo_de_factura_a_cuenta.sql';
  END IF;
END
$$;
