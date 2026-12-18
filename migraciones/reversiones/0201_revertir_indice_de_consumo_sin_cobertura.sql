-- 0201_revertir_indice_de_consumo_sin_cobertura: deshace 0201. Quita el índice parcial de las auditorías de consumo sin cobertura. NO pierde datos (un índice no guarda nada que no esté en la
-- tabla). Sin el índice, el aviso de consumo sin cobertura sigue funcionando pero lee más.
-- Quita también SOLO la fila de esta migración del registro `migracion` (si la tabla existe), para que se pueda volver a aplicar; no toca ninguna otra fila.
-- Se corre a mano, revisada, en una sola transacción y con el dueño de la base. Repetible: DROP IF EXISTS y el DELETE no cambian nada la segunda vez.
--
--     BEGIN;
--     \i migraciones/reversiones/0201_revertir_indice_de_consumo_sin_cobertura.sql
--     COMMIT;

DROP INDEX IF EXISTS auditoria_empresa_consumo_sin_cobertura_ix;

-- La reversión quita también el registro de la migración (si la tabla de registro existe), para que se pueda volver a aplicar.
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0201_indice_de_consumo_sin_cobertura.sql';
  END IF;
END
$$;
