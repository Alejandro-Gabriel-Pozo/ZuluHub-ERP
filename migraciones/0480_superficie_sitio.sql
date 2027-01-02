-- 0480_superficie_sitio: `dominio` admite la superficie SITIO (sitio institucional de UNA empresa). Toda fila actual cumple los CHECK nuevos (son más amplios): no cambia ni borra datos.
DO $$
BEGIN
  IF to_regclass('public.dominio') IS NULL OR to_regclass('public.dominio_empresa_superficie_uk') IS NULL THEN
    RAISE EXCEPTION '0480 requiere 0007 y 0095 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE dominio
  DROP CONSTRAINT dominio_superficie_ck,
  ADD CONSTRAINT dominio_superficie_ck CHECK (superficie IN ('APP', 'CARTA', 'LANDING', 'CONSOLA', 'SITIO')),
  DROP CONSTRAINT dominio_superficie_duenio_ck,
  -- Una empresa tiene su aplicación, su carta o su sitio; el SITIO es siempre de una empresa (el de una marca es la LANDING).
  ADD CONSTRAINT dominio_superficie_duenio_ck CHECK (
    (duenio_empresa_id IS NULL AND superficie <> 'SITIO')
    OR (duenio_empresa_id IS NOT NULL AND superficie IN ('APP', 'CARTA', 'SITIO'))
  );

-- Un host de sitio vigente por empresa (www contra dominio pelado se resuelve redirigiendo en el hosting). El índice de 0095 (APP y CARTA) no se toca.
CREATE UNIQUE INDEX dominio_empresa_sitio_uk ON dominio (duenio_empresa_id)
  WHERE superficie = 'SITIO' AND estado <> 'RETIRADO';
