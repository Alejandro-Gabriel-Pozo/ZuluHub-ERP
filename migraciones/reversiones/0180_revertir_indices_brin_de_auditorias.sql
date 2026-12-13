-- 0180_revertir_indices_brin_de_auditorias: quita los tres índices BRIN de `creado_en` en las
-- tablas de auditoría. No toca ningún dato ni los índices btree existentes: solo vuelve esas
-- búsquedas por fecha a recorrer la tabla (o a usar el btree donde corresponda). Se corre en UNA
-- sola transacción con el dueño de la base. Repetirla con la migración ya revertida no cambia nada.
-- Borra la fila de 0180 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0180_revertir_indices_brin_de_auditorias.sql
--     COMMIT;
DROP INDEX IF EXISTS auditoria_acceso_grupo_creado_en_brin_idx;
DROP INDEX IF EXISTS auditoria_plataforma_creado_en_brin_idx;
DROP INDEX IF EXISTS auditoria_empresa_creado_en_brin_idx;
DO
$$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0180_indices_brin_de_auditorias.sql';
  END IF;
END
$$;
