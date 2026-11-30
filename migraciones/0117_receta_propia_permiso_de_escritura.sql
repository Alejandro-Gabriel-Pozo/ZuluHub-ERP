-- 0117_receta_propia_permiso_de_escritura: la aplicación puede escribir las columnas de la receta propia por sucursal. Tramo T4 de «receta propia por sucursal».
-- Diseño: Pedernal-docs/11-especificaciones/receta-propia-por-sucursal-diseno.md §1 punto 4 (decisión 74 del dueño; permisos confirmados el 27/11/2026).
-- NÚMERO PROVISIONAL: lo confirma el orquestador al abrir el PR.
--
-- QUÉ CAMBIA (aditivo): `GRANT INSERT (sucursal_id, origen_numero) ON composicion TO pedernal_app`. Los permisos de `composicion` son por columna (0032 hizo lo mismo con `pasos`):
-- sin este permiso la aplicación no puede crear una receta propia. Hasta ahora (0116) solo el dueño de la base podía. Solo inserción: la tabla sigue sin UPDATE ni DELETE para la aplicación.
--
-- QUÉ NO CAMBIA: ningún dato, ninguna restricción ni disparador (0116 ya valida el ámbito, el origen y los ciclos). Con el código anterior y esta base todo anda igual (no escribe esas columnas).
-- Reversión: `migraciones/reversiones/0117_revertir_receta_propia_permiso_de_escritura.sql` (quita el permiso; no toca filas). DEPENDE de 0116 (las columnas); se comprueba al empezar.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'composicion' AND column_name = 'origen_numero') THEN
    RAISE EXCEPTION '0117 necesita 0116 (composicion.origen_numero no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT INSERT (sucursal_id, origen_numero) ON composicion TO pedernal_app;
