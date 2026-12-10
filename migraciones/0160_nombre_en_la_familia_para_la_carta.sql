-- 0160_nombre_en_la_familia_para_la_carta: FAM-2 (dueño, 10/12/2026): la carta pública dibuja las familias agrupadas y, dentro de cada una, el «nombre dentro de la familia» de cada producto (0159).
-- QUÉ HACE: da al rol público de la carta (`pedernal_publico`) el SELECT de UNA columna, `miembro_de_familia.nombre_en_familia`. NADA MÁS: no lee `nombre_en_familia_clave` (es solo de comparación, la usa
-- la aplicación al escribir), ni ninguna otra columna nueva, ni toca políticas, tablas ni datos. La fila que puede ver sigue acotada por la política de 0079 (`miembro_de_familia_publico_leer`):
-- solo miembros VIGENTES (`quitado_en IS NULL`) de la empresa de una carta EN LÍNEA con el código de la visita. Una columna con permiso por columna no se ve por `SELECT *`: el lector pide la lista exacta.
-- Solo AGREGA un permiso (aditiva). Reversión: `migraciones/reversiones/0160_revertir_nombre_en_la_familia_para_la_carta.sql` (no pierde datos: solo quita el permiso).
-- DEPENDE de 0159 (la columna) y de 0079 (la tabla y la política pública); se comprueba al empezar. Probada por `test/integracion/familias-carta-publica-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.miembro_de_familia') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'miembro_de_familia' AND column_name = 'nombre_en_familia') THEN
    RAISE EXCEPTION 'la carta pública con familias requiere 0079 y 0159 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF has_column_privilege('pedernal_publico', 'public.miembro_de_familia', 'nombre_en_familia', 'SELECT') THEN
    RAISE EXCEPTION '0160 ya está aplicada (el rol público ya lee nombre_en_familia)' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT SELECT (nombre_en_familia) ON miembro_de_familia TO pedernal_publico;
