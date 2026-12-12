-- 0174_revertir_producto_fuera_de_la_carta: quita la marca `fuera_de_carta` y deja la política del rol público como estaba con 0149. FRENA (55000) si alguna fila tiene la marca encendida: son
-- los productos que el dueño decidió no ofrecer hoy, y no se descartan sin su decisión (avisarle antes de correrla). Sin filas encendidas no se pierde nada: la columna solo tenía el valor
-- por defecto. Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos).
-- Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0174_revertir_producto_fuera_de_la_carta.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0174 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_marcadas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'disponibilidad_de_producto' AND column_name = 'fuera_de_carta') THEN
    RAISE EXCEPTION '0174 no está aplicada (la columna fuera_de_carta no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_marcadas FROM public.disponibilidad_de_producto WHERE fuera_de_carta;
  IF v_marcadas > 0 THEN
    RAISE EXCEPTION 'hay % productos fuera de la carta: no se revierte sin decisión del dueño', v_marcadas USING ERRCODE = '55000';
  END IF;
END
$$;

-- Primero la política (lee la columna), después los privilegios y la columna.
ALTER POLICY producto_publico_de_carta ON producto
  USING (
    activo AND seccion_de_carta_id IS NOT NULL AND clase_de_uso IN ('VENDIBLE', 'REVENTA')
    AND EXISTS (
      SELECT 1 FROM public.carta_publica c
       WHERE c.codigo = current_setting('app.codigo_de_carta', true) AND c.empresa_id = producto.empresa_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.disponibilidad_de_producto d
       WHERE d.empresa_id = producto.empresa_id AND d.producto_id = producto.id AND d.oculto
    )
  );
REVOKE SELECT (fuera_de_carta) ON public.disponibilidad_de_producto FROM pedernal_publico;
REVOKE UPDATE (fuera_de_carta) ON public.disponibilidad_de_producto FROM pedernal_app;
REVOKE INSERT (fuera_de_carta) ON public.disponibilidad_de_producto FROM pedernal_app;
ALTER TABLE public.disponibilidad_de_producto DROP COLUMN fuera_de_carta;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0174_producto_fuera_de_la_carta.sql';
  END IF;
END
$$;
