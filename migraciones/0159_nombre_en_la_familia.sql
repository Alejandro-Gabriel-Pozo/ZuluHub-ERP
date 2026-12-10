-- 0159_nombre_en_la_familia: FAM-1 (dueño, 10/12/2026, «si»): el «nombre dentro de la familia», un dato OPCIONAL de la PERTENENCIA de un producto a una familia, solo para MOSTRARLO dentro de la familia agrupada
-- en la carta y en el POS («Zero» en vez de «Coca-Cola Zero 500 cc»). El ticket, la comanda, la factura, el stock y la página del producto siguen llevando el nombre completo.
-- QUÉ HACE: agrega a `miembro_de_familia` dos columnas NULLABLE (`nombre_en_familia` y su clave de comparación) con sus CHECK y UNA única parcial por familia entre los miembros vigentes; da a la aplicación el
-- INSERT y el UPDATE de esas dos columnas. No copia ni cambia ninguna fila: todo lo existente queda en NULL (se ve el nombre completo). El disparador `miembro_de_familia_validar` (0079) NO cambia: ya deja
-- cambiar cualquier columna que no sea de identidad en un miembro vigente y frena todo cambio en uno quitado (un miembro quitado conserva el nombre que tenía).
-- El largo (60) vive en `src/primitivas/texto/nombre-en-la-familia.ts` (`LARGO_MAXIMO_DEL_NOMBRE_EN_LA_FAMILIA`); el CHECK lo repite y una prueba compara las dos.
-- Solo AGREGA (aditiva). Reversión: `migraciones/reversiones/0159_revertir_nombre_en_la_familia.sql` (FRENA si hay algún nombre cargado: se perdería lo que escribió una persona).
-- DEPENDE de 0079 (`miembro_de_familia`) y 0025 (`texto_de_catalogo_valido`); se comprueba al empezar. Probada por `test/integracion/familias-nombre-en-la-familia-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.miembro_de_familia') IS NULL OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'el nombre dentro de la familia requiere 0025 y 0079 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'miembro_de_familia' AND column_name IN ('nombre_en_familia', 'nombre_en_familia_clave')) THEN
    RAISE EXCEPTION '0159 ya está aplicada (miembro_de_familia ya tiene el nombre dentro de la familia)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE miembro_de_familia
  ADD COLUMN nombre_en_familia text,
  ADD COLUMN nombre_en_familia_clave text;

ALTER TABLE miembro_de_familia
  ADD CONSTRAINT miembro_nombre_en_familia_ck CHECK (nombre_en_familia IS NULL OR texto_de_catalogo_valido(nombre_en_familia, 60)),
  -- La clave existe si y solo si hay nombre; NFC y minúsculas pueden alargar el texto: 3 veces el largo del nombre.
  ADD CONSTRAINT miembro_nombre_en_familia_clave_ck CHECK (
    (nombre_en_familia IS NULL) = (nombre_en_familia_clave IS NULL)
    AND (nombre_en_familia_clave IS NULL OR char_length(nombre_en_familia_clave) BETWEEN 1 AND 180)
  );

-- Único dentro de la familia (sin mayúsculas ni tildes de composición) entre los miembros vigentes; el mismo nombre corto en OTRA familia es válido.
CREATE UNIQUE INDEX miembro_nombre_en_familia_uk ON miembro_de_familia (empresa_id, familia_id, nombre_en_familia_clave)
  WHERE quitado_en IS NULL AND nombre_en_familia_clave IS NOT NULL;

GRANT INSERT (nombre_en_familia, nombre_en_familia_clave) ON miembro_de_familia TO pedernal_app;
GRANT UPDATE (nombre_en_familia, nombre_en_familia_clave) ON miembro_de_familia TO pedernal_app;

-- La política de UPDATE de 0079 (`miembro_de_familia_app_cambiar`) solo deja pasar al que QUITA (exige `quitado_por` = quien opera). Poner o cambiar el nombre es otro cambio: sobre un miembro VIGENTE, que sigue
-- vigente y sin quitar (`quitado_en` y `quitado_por` siguen vacíos). Las políticas se suman (OR); el disparador `miembro_de_familia_validar` sigue congelando los miembros quitados y la identidad.
CREATE POLICY miembro_de_familia_app_renombrar ON miembro_de_familia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND quitado_en IS NULL)
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND quitado_en IS NULL AND quitado_por IS NULL
  );
