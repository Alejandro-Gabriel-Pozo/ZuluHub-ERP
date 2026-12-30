-- 0289_tipo_vendido_en_la_noche: qué TIPO de habitación se vendió en cada noche pactada (dueño, 29/12/2026: DEC-RES-132, actas A-94 y A-97).
-- ADITIVA: una columna que admite vacío y su clave foránea. No toca filas: las noches anteriores quedan vacías y NO se completan solas.
--
--  * La escribe la aplicación al crear el renglón y no cambia nunca (la inmutabilidad del renglón, `renglon_pactado_validar_cambio` de 0213, ya la cubre).
--  * Clave foránea compuesta: el tipo es de la misma empresa y sucursal que la noche.
--  * Reversión: `migraciones/reversiones/0289_revertir_tipo_vendido_en_la_noche.sql`. FRENA (55000) si alguna noche ya lo tiene.

DO $$
BEGIN
  IF to_regclass('public.renglon_pactado') IS NULL OR to_regclass('public.categoria_de_recurso') IS NULL THEN
    RAISE EXCEPTION '0289 requiere 0168 y 0213 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'renglon_pactado' AND column_name = 'tipo_vendido_id') THEN
    RAISE EXCEPTION 'la columna de 0289 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE renglon_pactado ADD COLUMN tipo_vendido_id uuid;
ALTER TABLE renglon_pactado ADD CONSTRAINT renglon_pactado_tipo_vendido_fkey
  FOREIGN KEY (tipo_vendido_id, empresa_id, sucursal_id) REFERENCES categoria_de_recurso (id, empresa_id, sucursal_id);
GRANT INSERT (tipo_vendido_id) ON renglon_pactado TO pedernal_app;
