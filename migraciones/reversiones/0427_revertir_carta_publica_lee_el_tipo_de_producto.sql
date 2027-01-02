-- 0427_revertir_carta_publica_lee_el_tipo_de_producto: le quita al rol público la lectura de `producto.tipo`. Antes de revertirla hay que volver a una versión de la aplicación que no lea esa columna en la carta.
DO $$
BEGIN
  IF NOT has_column_privilege('pedernal_publico', 'public.producto', 'tipo', 'SELECT') THEN
    RAISE EXCEPTION '0427 no está aplicada (pedernal_publico no lee producto.tipo)' USING ERRCODE = '55000';
  END IF;
END
$$;

REVOKE SELECT (tipo) ON public.producto FROM pedernal_publico;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0427_carta_publica_lee_el_tipo_de_producto.sql';
  END IF;
END
$$;
