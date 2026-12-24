-- 0227_incluidos_copiados_sin_motivo: copiar el precio pactado de una noche con un concepto INCLUIDO (p. ej. el desayuno) falla: la copia es un renglón `PACTADO` de importe 0 sin motivo de cortesía, y
-- `renglon_gratis_con_motivo_ck` (0213) solo dejaba pasar un 0 sin motivo si venía de la tarifa. Se RELAJA esa única restricción para las copias (`PACTADO`) de un incluido (`INCLUIDO` o
-- `MENOR_INCLUIDO`). Todo otro 0 sigue exigiendo motivo. No toca datos ni funciones; toda fila válida antes sigue siéndolo (la condición nueva solo AGREGA un caso permitido).
--
-- El `COALESCE` es necesario: `clave_de_ocupacion` puede ser nula y un CHECK que da NULL deja pasar la fila.
-- `ADD CONSTRAINT` revisa las filas existentes y toma un bloqueo exclusivo sobre `renglon_pactado` mientras dura (tabla chica; el módulo está en desarrollo).
-- Reversión: `migraciones/reversiones/0227_revertir_incluidos_copiados_sin_motivo.sql` (FRENA si ya hay copias de incluidos). DEPENDE de 0213 y 0219.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = to_regclass('public.renglon_pactado') AND c.conname = 'renglon_clave_ck' AND pg_get_constraintdef(c.oid) LIKE '%MENOR_INCLUIDO%'
  ) THEN
    RAISE EXCEPTION '0227 necesita 0213 y 0219 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = to_regclass('public.renglon_pactado') AND c.conname = 'renglon_gratis_con_motivo_ck' AND pg_get_constraintdef(c.oid) LIKE '%INCLUIDO%'
  ) THEN
    RAISE EXCEPTION '0227 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE renglon_pactado DROP CONSTRAINT renglon_gratis_con_motivo_ck;
ALTER TABLE renglon_pactado ADD CONSTRAINT renglon_gratis_con_motivo_ck CHECK (
  importe <> 0 OR origen = 'TARIFA' OR motivo_de_cortesia IS NOT NULL
  OR COALESCE(origen = 'PACTADO' AND clave_de_ocupacion IN ('INCLUIDO', 'MENOR_INCLUIDO'), false)
);
