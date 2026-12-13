-- 0177_revertir_estadia_para_huesped_recurrente: quita los tres índices de reconocimiento de huésped de `estadia`. No toca ningún dato: solo vuelve la búsqueda a recorrer la tabla.
-- Se corre en UNA sola transacción con el dueño de la base. Repetirla con la migración ya revertida no cambia nada. Borra la fila de 0177 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0177_revertir_estadia_para_huesped_recurrente.sql
--     COMMIT;
DROP INDEX IF EXISTS estadia_por_telefono_idx;
DROP INDEX IF EXISTS estadia_por_email_idx;
DROP INDEX IF EXISTS estadia_por_documento_idx;
DO
$$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0177_estadia_para_huesped_recurrente.sql';
  END IF;
END
$$;
