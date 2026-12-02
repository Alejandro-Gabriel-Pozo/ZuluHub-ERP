-- 0123_revertir_nombre_de_direccion_de_la_carta: quita el nombre de dirección de la carta. FRENA (no cambia nada) si alguna carta tiene un nombre cargado: quitarlo rompería direcciones ya impresas o compartidas.
-- Sin nombres, quita la política, el disparador, la unicidad, las restricciones, las dos columnas y las dos funciones. Revertir el código y la base juntos. `marca_id` es un dato derivado: no se pierde nada al quitarlo.
-- Se corre a mano, revisada, en una sola transacción. No usa CASCADE. Se puede repetir. Borra la fila de 0123 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0123_revertir_nombre_de_direccion_de_la_carta.sql
--     COMMIT;

DO $$
BEGIN
  IF to_regclass('public.carta_publica') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carta_publica' AND column_name = 'nombre_de_direccion'
  ) THEN
    IF EXISTS (SELECT 1 FROM public.carta_publica WHERE nombre_de_direccion IS NOT NULL) THEN
      RAISE EXCEPTION 'hay cartas con nombre de dirección: revertir las dejaría sin esa dirección; quitá antes los nombres' USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

DROP POLICY IF EXISTS carta_publica_publico_leer_por_nombre ON carta_publica;
DROP TRIGGER IF EXISTS carta_publica_marca_de_la_empresa ON carta_publica;
DROP FUNCTION IF EXISTS carta_publica_fijar_marca();
DROP INDEX IF EXISTS carta_publica_nombre_de_direccion_uk;
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_nombre_con_marca_ck;
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_nombre_de_direccion_ck;
ALTER TABLE carta_publica DROP COLUMN IF EXISTS nombre_de_direccion;
ALTER TABLE carta_publica DROP COLUMN IF EXISTS marca_id;
DROP FUNCTION IF EXISTS nombre_de_direccion_valido(text);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0123_nombre_de_direccion_de_la_carta.sql';
  END IF;
END
$$;
