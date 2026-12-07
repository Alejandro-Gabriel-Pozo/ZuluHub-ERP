-- 0144_reintegro_de_proveedor_en_efectivo: el reintegro de un proveedor en EFECTIVO (Compras, tramo CP-4b; decisiones del dueño del 05/12/2026, DEC-COM-160 a 164): la plata que devuelve el proveedor entra a una caja abierta en la misma transacción
-- del reintegro (el ingreso por origen de Caja, PR-CAJ-5). Hasta 0136 el efectivo estaba prohibido en la base (`medio_de_reintegro_medio_ck` no lo listaba); esta migración lo admite.
--
-- QUÉ HACE: reemplaza el CHECK `medio_de_reintegro_medio_ck` de `medio_de_reintegro` por el mismo con `'EFECTIVO'` en la lista. NADA MÁS: no toca ninguna fila, ni la suma exacta de los medios, ni «un medio por línea» (`uno_por_medio_uk`), ni los
-- disparadores de 0136 (ninguno nombra el efectivo: lo único que lo cerraba era ese CHECK). El rastro de la caja NO se copia al reintegro: el movimiento de caja lo guarda por su origen (`REINTEGRO_DE_PROVEEDOR`, id del reintegro).
-- RELAJA un CHECK (acepta más, no menos): es compatible hacia atrás (el código de antes nunca manda efectivo y sigue andando) y no cambia ningún dato existente (el CHECK nuevo lo cumplen todas las filas que cumplían el viejo).
-- Un medio que no está en la lista (`CHEQUE`, vacío) sigue rechazado.
-- Reversión: `migraciones/reversiones/0144_revertir_reintegro_de_proveedor_en_efectivo.sql`: restaura el CHECK de 0136 y FRENA si hay filas con `medio = 'EFECTIVO'` (restaurarlo con ellas es imposible, y borrarlas sería perder dónde entró la plata de un
-- reintegro). Sin filas de efectivo no se pierde nada.
-- DEPENDE de 0136 (`medio_de_reintegro`); se comprueba al empezar. Probada por `test/integracion/compras-reintegro-efectivo-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.medio_de_reintegro') IS NULL THEN
    RAISE EXCEPTION '0144 necesita 0136 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.medio_de_reintegro'::regclass AND conname = 'medio_de_reintegro_medio_ck'
  ) THEN
    RAISE EXCEPTION 'falta el CHECK medio_de_reintegro_medio_ck de 0136: alguien lo cambió a mano; hay que revisarlo antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE medio_de_reintegro DROP CONSTRAINT medio_de_reintegro_medio_ck;
ALTER TABLE medio_de_reintegro
  ADD CONSTRAINT medio_de_reintegro_medio_ck CHECK (medio IN ('EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'QR', 'OTRO'));
