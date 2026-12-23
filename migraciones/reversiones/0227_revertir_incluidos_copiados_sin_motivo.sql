-- 0227_revertir: vuelve `renglon_gratis_con_motivo_ck` a la de 0213 y borra la fila del registro. No toca datos. FRENA si hay copias de incluidos (la restricción anterior las rechaza; los renglones no
-- se borran: se corrige hacia adelante).
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0227_revertir_incluidos_copiados_sin_motivo.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = to_regclass('public.renglon_pactado') AND c.conname = 'renglon_gratis_con_motivo_ck' AND pg_get_constraintdef(c.oid) LIKE '%INCLUIDO%'
  ) THEN
    RAISE EXCEPTION '0227 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.renglon_pactado WHERE importe = 0 AND origen <> 'TARIFA' AND motivo_de_cortesia IS NULL) THEN
    RAISE EXCEPTION '0227 no se revierte: hay incluidos copiados (renglones en cero sin motivo); no se borran sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE renglon_pactado DROP CONSTRAINT renglon_gratis_con_motivo_ck;
ALTER TABLE renglon_pactado ADD CONSTRAINT renglon_gratis_con_motivo_ck CHECK (importe <> 0 OR origen = 'TARIFA' OR motivo_de_cortesia IS NOT NULL);

DELETE FROM public.migracion WHERE nombre = '0227_incluidos_copiados_sin_motivo.sql';
