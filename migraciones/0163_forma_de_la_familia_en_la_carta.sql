-- 0163_forma_de_la_familia_en_la_carta: FAM selector (dueño, 10/12/2026, «Si selector»): cada familia elige CÓMO se muestra en la carta pública: «Descripción» (precio una vez y los productos debajo como texto), «Tabla» (tipos por medidas)
-- o «En fila» (cada producto con su precio). Es un dato OPCIONAL de la familia; sin valor (NULL) rige la regla automática de la carta (la misma de antes del selector), así que NO cambia ninguna familia existente.
-- QUÉ HACE: agrega a `familia_de_producto` UNA columna nullable, `forma_en_la_carta`, con su CHECK de valores cerrados (la lista vive en `src/modulos/catalogo/dominio/familia.ts`,
-- `FORMAS_DE_LA_FAMILIA_EN_LA_CARTA`; el CHECK la repite y una prueba compara las dos); da a la aplicación el UPDATE de esa columna (el alta no la elige: nace en NULL, no hace falta INSERT) y al rol público de la carta
-- (`pedernal_publico`) el SELECT de ESA columna y nada más. No copia ni cambia ninguna fila ni toca políticas. El disparador `familia_de_producto_version` (0079) ya sube la versión y la fecha con cualquier UPDATE:
-- el control de versión de la familia cubre este cambio sin código nuevo en la base.
-- Solo AGREGA (aditiva). Reversión: `migraciones/reversiones/0163_revertir_forma_de_la_familia_en_la_carta.sql` (FRENA si alguna familia tiene una forma elegida: se perdería lo que eligió una persona).
-- DEPENDE de 0079 (`familia_de_producto`); se comprueba al empezar. Probada por `test/integracion/familias-forma-en-la-carta-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.familia_de_producto') IS NULL THEN
    RAISE EXCEPTION 'la forma de la familia en la carta requiere 0079 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'familia_de_producto' AND column_name = 'forma_en_la_carta') THEN
    RAISE EXCEPTION '0163 ya está aplicada (familia_de_producto ya tiene forma_en_la_carta)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE familia_de_producto
  ADD COLUMN forma_en_la_carta text,
  ADD CONSTRAINT familia_forma_en_la_carta_ck CHECK (forma_en_la_carta IS NULL OR forma_en_la_carta IN ('DESCRIPCION', 'TABLA', 'EN_FILA'));

GRANT UPDATE (forma_en_la_carta) ON familia_de_producto TO pedernal_app;
GRANT SELECT (forma_en_la_carta) ON familia_de_producto TO pedernal_publico;
