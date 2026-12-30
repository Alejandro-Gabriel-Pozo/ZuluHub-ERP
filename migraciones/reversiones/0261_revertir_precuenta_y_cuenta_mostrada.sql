-- Reversión de 0261. DESTRUCTIVA: borra las precuentas impresas y las marcas «cuenta mostrada» (no se recuperan). Con datos se niega; el dueño confirma con
--   SET LOCAL pedernal.confirmar_reversion = 'SI';
-- Los trabajos de impresión de precuentas no se borran (son historia): con alguno, la reversión se niega siempre.

DO $$
DECLARE v_total bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM trabajo_de_impresion WHERE documento_tipo = 'PRECUENTA') THEN
    RAISE EXCEPTION 'hay impresiones de precuentas: no se puede revertir 0261' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM precuenta) + (SELECT count(*) FROM cuenta_mostrada) INTO v_total;
  IF v_total > 0 AND coalesce(current_setting('pedernal.confirmar_reversion', true), '') <> 'SI' THEN
    RAISE EXCEPTION 'hay % filas de precuentas y cuentas mostradas que esta reversión borraría (no se recuperan): avisar al dueño y repetir con SET LOCAL pedernal.confirmar_reversion = ''SI''', v_total
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE trabajo_de_impresion DROP CONSTRAINT trabajo_imp_tipo_ck;
ALTER TABLE trabajo_de_impresion ADD CONSTRAINT trabajo_imp_tipo_ck CHECK (documento_tipo IN ('COMANDA', 'ANULACION', 'TICKET'));
DROP TABLE cuenta_mostrada;
DROP TABLE precuenta;
DROP FUNCTION cuenta_mostrada_al_insertar();
DROP FUNCTION precuenta_al_insertar();
DELETE FROM migracion WHERE nombre = '0261_precuenta_y_cuenta_mostrada.sql';
