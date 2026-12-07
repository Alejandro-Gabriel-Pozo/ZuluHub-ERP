-- 0120_logo_del_portal: el portal de la empresa guarda el LOGO de la empresa (el que se ve en el encabezado de la página pública), por dirección externa. Portal de la vidriera, E-3.
-- Diseño: el dueño pega el link del logo (Cloudinary, igual que la imagen del portal y los logos de las cartas); se guardan las cinco PARTES, juntas o ninguna (`imagen_externa_valida`, 0077). La bandera
-- `logo_visible` (0078) ya decía si se muestra; esto dice CUÁL. SUPUESTO (DEC-CAT-012): vive en `portal_de_empresa` y no en `identidad_de_carta_empresa` (que hoy no tiene quién la escriba); moverlo es otra migración.
--
-- QUÉ CAMBIA (aditivo): cinco columnas que admiten vacío en `portal_de_empresa`, su restricción (las cinco partes juntas o ninguna) y los permisos por columna: la aplicación las escribe (INSERT y UPDATE) y el
-- rol público las lee (SELECT). Ninguna fila existente cambia (todas quedan sin logo).
-- QUÉ NO CAMBIA: ninguna política, ninguna otra columna ni permiso. Con el código anterior y esta base todo anda igual (no escribe esas columnas ni las pide).
-- Reversión: `migraciones/reversiones/0120_revertir_logo_del_portal.sql` (FRENA si algún portal tiene logo cargado; sin logos, quita las columnas). DEPENDE de 0078 y 0077; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.portal_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0120 necesita 0078 (portal_de_empresa no existe)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.imagen_externa_valida(text, text, text, text, text)') IS NULL THEN
    RAISE EXCEPTION '0120 necesita 0077 (imagen_externa_valida no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE portal_de_empresa
  ADD COLUMN IF NOT EXISTS logo_proveedor text,
  ADD COLUMN IF NOT EXISTS logo_cuenta text,
  ADD COLUMN IF NOT EXISTS logo_id_publico text,
  ADD COLUMN IF NOT EXISTS logo_version text,
  ADD COLUMN IF NOT EXISTS logo_extension text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_de_empresa_logo_ck' AND conrelid = 'public.portal_de_empresa'::regclass) THEN
    ALTER TABLE portal_de_empresa ADD CONSTRAINT portal_de_empresa_logo_ck
      CHECK (imagen_externa_valida(logo_proveedor, logo_cuenta, logo_id_publico, logo_version, logo_extension));
  END IF;
END
$$;

GRANT INSERT (logo_proveedor, logo_cuenta, logo_id_publico, logo_version, logo_extension) ON portal_de_empresa TO pedernal_app;
GRANT UPDATE (logo_proveedor, logo_cuenta, logo_id_publico, logo_version, logo_extension) ON portal_de_empresa TO pedernal_app;
GRANT SELECT (logo_proveedor, logo_cuenta, logo_id_publico, logo_version, logo_extension) ON portal_de_empresa TO pedernal_publico;
