-- 0217_alicuota_en_materia_prima_e_insumo: la materia prima y el insumo pueden guardar su alícuota de IVA en la ficha (dueño, 22/12/2026, DEC-COM-209), para que la línea de la factura de compra arranque con ella.
-- La alícuota solo PRECARGA: manda la factura del proveedor y nada la compara con la ficha. `se_vende` no cambia (la columna generada sigue exigiendo una clase que vende).
--
-- Cambio de restricción, no de datos: reemplaza `producto_clase_sin_venta_ck` (0025). Sección, nombre de cocina y descripción siguen prohibidos si la clase no vende; la alícuota se permite además en
-- MATERIA_PRIMA e INSUMO (ELABORADO y los combos siguen sin ella). AFLOJA el control: ninguna fila que cumplía el anterior puede incumplir el nuevo. No modifica filas, funciones, roles ni permisos, y el código
-- anterior sigue funcionando con la base nueva. El código nuevo NO funciona con la base vieja (guardar la alícuota de una materia prima falla por el CHECK): se migra ANTES de desplegar.
-- DROP y ADD van en UNA sola sentencia: no queda un instante sin control. Toma el bloqueo ACCESS EXCLUSIVE de `producto` mientras valida las filas (la tabla del catálogo es chica: milisegundos).
-- Reversión: `migraciones/reversiones/0217_revertir_alicuota_en_materia_prima_e_insumo.sql` (frena si ya hay fichas con alícuota en esas clases).
-- DEPENDE de 0025 (la tabla y la restricción); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.producto') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'producto_clase_sin_venta_ck' AND conrelid = 'public.producto'::regclass) THEN
    RAISE EXCEPTION '0217 necesita 0025 (producto y producto_clase_sin_venta_ck)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.producto
  DROP CONSTRAINT producto_clase_sin_venta_ck,
  ADD CONSTRAINT producto_clase_sin_venta_ck CHECK (
    clase_de_uso IN ('VENDIBLE', 'REVENTA')
    OR (seccion_de_carta_id IS NULL AND nombre_de_cocina IS NULL AND descripcion_en_carta IS NULL
        AND (alicuota_iva IS NULL OR clase_de_uso IN ('MATERIA_PRIMA', 'INSUMO'))));
