-- 0174_producto_fuera_de_la_carta (numeración PROVISORIA: la fija quien integra): «hoy no ofrecemos esto». Una marca nueva en la fila de disponibilidad del producto que lo saca de la CARTA
-- PÚBLICA y del QR (es la misma carta), por local o por toda la empresa, SIN tocar el punto de venta, los conteos ni la recepción de mercadería. Decisión del dueño del 12/12/2026 («poder
-- decir, ok hoy no ofrecemos esto, tengamos o no stock»; lo único que importa es si el producto se VE o NO se ve en la carta). CONVIVE con «Ocultar» (`oculto`, con su regla de stock de 0049):
-- son dos marcas independientes en la misma fila.
--
-- Es ADITIVA y compatible hacia atrás: UNA columna nueva con valor por defecto `false` (= el comportamiento de hoy: nadie está «fuera de la carta»), tres privilegios por columna y UNA
-- política reescrita (`ALTER POLICY`, una sola sentencia: no hay instante sin política). Ninguna fila existente cambia de valor ni de significado; el código anterior sigue andando (no manda la
-- columna nueva: toma el valor por defecto).
--
-- Reglas de esta migración (las mismas de 0001 a 0172):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0174_revertir_producto_fuera_de_la_carta.sql`. FRENA (55000) si alguna fila tiene la marca encendida: es lo que el
--    dueño decidió no ofrecer hoy, y no se descarta sin su decisión.
--  * Sin DELETE ni TRUNCATE nuevos; ninguna función nueva ni SECURITY DEFINER; RLS ya activa y forzada (0043): no se toca. Privilegios por columna.
--  * NO se toca la función de stock de 0049 (`producto_oculto_en_el_deposito`): sigue mirando solo `oculto`. Por eso «fuera de la carta» no frena compras, conteos ni ajustes.
--  * Ninguna política ni lector del punto de venta mira la marca nueva: el POS no cambia.
--  * DEPENDE de 0043 (disponibilidad), 0044 (política del rol público) y 0149 (su versión actual); se comprueba al empezar.
--
-- Decisiones de diseño (a probar con `test/integracion/`):
--  F1. `fuera_de_carta` es independiente de `oculto`: la misma fila (producto, alcance) puede tener las dos, una o ninguna. Una fila con las dos en `false` equivale a no tener fila.
--  F2. El alcance es el de la fila: `sucursal_id` NULO = toda la empresa; un local, solo ese local. La regla de lectura es la de `oculto` (`ocultoPor`): la empresa gana sobre el local.
--  F3. La política `producto_publico_de_carta` del rol público (0149) pasa a excluir también `fuera_de_carta`: la base sigue copiando la regla del lector (paridad política = lector, la
--      prueba `carta-publica-oculto-paridad` se amplía). El rol público recibe SELECT de la columna nueva porque la política la lee con SUS privilegios.
--  F4. Los lectores del código (la carta pública) tratan «fuera de la carta» como oculto SOLO para la carta; el punto de venta (`cotizarParaVender`, `productosParaVender`) no la lee.

DO $$
BEGIN
  IF to_regclass('public.disponibilidad_de_producto') IS NULL THEN
    RAISE EXCEPTION 'producto fuera de la carta requiere 0043 aplicada antes (falta disponibilidad_de_producto)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'disponibilidad_de_producto' AND column_name = 'fuera_de_carta') THEN
    RAISE EXCEPTION 'la marca fuera_de_carta nace en 0174: la columna ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'producto' AND policyname = 'producto_publico_de_carta') THEN
    RAISE EXCEPTION 'producto fuera de la carta requiere 0044 y 0149 aplicadas antes (falta la política producto_publico_de_carta)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE disponibilidad_de_producto ADD COLUMN fuera_de_carta boolean NOT NULL DEFAULT false;

-- La aplicación escribe la marca (el alta de la fila y el cambio), por columna. `oculto` sigue siendo obligatorio en el alta: una fila «solo fuera de la carta» nace con `oculto = false`.
GRANT INSERT (fuera_de_carta) ON disponibilidad_de_producto TO pedernal_app;
GRANT UPDATE (fuera_de_carta) ON disponibilidad_de_producto TO pedernal_app;
-- El rol público la lee por columna (la política de producto la consulta con sus privilegios).
GRANT SELECT (fuera_de_carta) ON disponibilidad_de_producto TO pedernal_publico;

-- La política de 0149, con una sola diferencia: el producto «fuera de la carta» tampoco se ve (la empresa o la sucursal de la carta; las filas de otros locales no llegan al rol público).
ALTER POLICY producto_publico_de_carta ON producto
  USING (
    activo AND seccion_de_carta_id IS NOT NULL AND clase_de_uso IN ('VENDIBLE', 'REVENTA')
    AND EXISTS (
      SELECT 1 FROM public.carta_publica c
       WHERE c.codigo = current_setting('app.codigo_de_carta', true) AND c.empresa_id = producto.empresa_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.disponibilidad_de_producto d
       WHERE d.empresa_id = producto.empresa_id AND d.producto_id = producto.id AND (d.oculto OR d.fuera_de_carta)
    )
  );
