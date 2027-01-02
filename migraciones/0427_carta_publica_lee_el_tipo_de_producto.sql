-- 0427_carta_publica_lee_el_tipo_de_producto: el rol público de la carta lee SOLO una columna más de `producto`, `tipo` (bien o servicio, 0426). Es un permiso de lectura; no toca filas, políticas ni otras columnas.
--
--  * Para qué: una promoción con un lugar «toda la sección» no se muestra en la carta si en esa sección solo queda un servicio (un servicio no entra en una promoción: no se podría vender).
--  * Qué filas ve sigue igual: la política de 0044/0149/0174 (aislamiento por empresa y por carta) no cambia.
--  * Reversión: `migraciones/reversiones/0427_revertir_carta_publica_lee_el_tipo_de_producto.sql`.
DO $$
BEGIN
  IF has_column_privilege('pedernal_publico', 'public.producto', 'tipo', 'SELECT') THEN
    RAISE EXCEPTION '0427 ya está aplicada (pedernal_publico ya lee producto.tipo)' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT SELECT (tipo) ON public.producto TO pedernal_publico;
