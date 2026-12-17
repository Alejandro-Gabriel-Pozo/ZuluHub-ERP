-- 0200_revertir_indice_de_excepciones_de_control_de_stock: deshace 0200. Quita el índice parcial de las excepciones de control de stock. NO pierde datos
-- (un índice no guarda nada que no esté en la tabla). Sin el índice, el reporte diario de excepciones sigue funcionando pero lee más.
-- Se corre a mano, revisada, en una sola transacción y con el dueño de la base. Repetible: DROP IF EXISTS no cambia nada la segunda vez.
--
--     BEGIN;
--     \i migraciones/reversiones/0200_revertir_indice_de_excepciones_de_control_de_stock.sql
--     COMMIT;

DROP INDEX IF EXISTS auditoria_empresa_control_excepcion_ix;
