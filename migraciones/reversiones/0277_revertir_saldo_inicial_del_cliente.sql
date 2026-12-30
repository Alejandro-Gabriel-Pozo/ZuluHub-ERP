-- 0277_revertir_saldo_inicial_del_cliente: deja la base como antes de 0277. FRENA (55000) si ya se usó: son registros de lo que se asentó.
ALTER TABLE saldo_inicial_del_cliente NO FORCE ROW LEVEL SECURITY;
ALTER TABLE asiento_de_saldo NO FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
  v_filas bigint;
BEGIN
  SELECT (SELECT count(*) FROM public.saldo_inicial_del_cliente)
       + (SELECT count(*) FROM public.asiento_de_saldo WHERE sentido = 'A_COBRAR' AND clase = 'SALDO_INICIAL') INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay saldos iniciales cargados: no se revierte; resolverlos a mano antes' USING ERRCODE = '55000';
  END IF;
END
$$;
ALTER TABLE asiento_de_saldo FORCE ROW LEVEL SECURITY;
DROP TABLE saldo_inicial_del_cliente;
DROP FUNCTION saldo_inicial_validar();
ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.clase_de_asiento DISABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.clase_de_asiento WHERE sentido = 'A_COBRAR' AND clase = 'SALDO_INICIAL';
ALTER TABLE public.clase_de_asiento ENABLE TRIGGER clase_de_asiento_solo_insercion;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;
DELETE FROM public.migracion WHERE archivo = '0277_saldo_inicial_del_cliente.sql';
