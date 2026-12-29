-- 0360_revertir_carga_por_script_sin_autor: vuelve a como era: lo que carguen los scripts DESPUÉS de revertir queda a nombre de quien firma el contexto. No toca ninguna fila: lo ya cargado sigue sin autor.
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0360_revertir_carga_por_script_sin_autor.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF to_regprocedure('public.sin_autor_en_carga()') IS NULL THEN
    RAISE EXCEPTION '0360 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER zz_producto_sin_autor_en_carga ON public.producto;
DROP TRIGGER zz_precio_de_venta_sin_autor_en_carga ON public.precio_de_venta;
DROP TRIGGER zz_familia_de_producto_sin_autor_en_carga ON public.familia_de_producto;
DROP TRIGGER zz_miembro_de_familia_sin_autor_en_carga ON public.miembro_de_familia;
DROP TRIGGER zz_ficha_de_opcion_sin_autor_en_carga ON public.ficha_de_opcion;
DROP TRIGGER zz_version_de_opcion_sin_autor_en_carga ON public.version_de_opcion;
DROP TRIGGER zz_auditoria_de_carga_sin_autor ON public.auditoria_empresa;
ALTER POLICY auditoria_empresa_app_alta ON public.auditoria_empresa WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND actor_persona_id IS NOT DISTINCT FROM (SELECT app_persona_id())
);
ALTER POLICY producto_app_alta ON public.producto WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND creado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
);
ALTER POLICY version_de_opcion_app_alta ON public.version_de_opcion WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND cargada_por IS NOT DISTINCT FROM (SELECT app_persona_id())
);
ALTER POLICY precio_de_venta_app_alta ON public.precio_de_venta WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND cargado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
);
ALTER POLICY familia_de_producto_app_alta ON public.familia_de_producto WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND creado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
);
ALTER POLICY miembro_de_familia_app_alta ON public.miembro_de_familia WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND agregado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  AND quitado_en IS NULL
);
ALTER POLICY ficha_de_opcion_app_alta ON public.ficha_de_opcion WITH CHECK (
  empresa_id = (SELECT app_empresa_id())
  AND empresa_operable(empresa_id)
  AND creado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
);
DROP FUNCTION public.sin_autor_en_carga();
DROP FUNCTION public.auditoria_de_carga_sin_autor();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0360_carga_por_script_sin_autor.sql';
  END IF;
END
$$;
