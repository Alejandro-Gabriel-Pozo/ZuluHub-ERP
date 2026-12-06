-- 0149_cerraduras_de_la_base: dos cerraduras que SOLO ESTRECHAN lo permitido (auditoría de invariantes, grupo AUD-AISL-2, PR-A; decisión del dueño DEC-AUD-004).
--
--  1. COM-17 · «quién registró» en Compras: la política de alta (INSERT) de siete tablas con `registrado_por NOT NULL` solo pedía empresa operable. Un error de código podía
--     guardar una compra, un pago, una recepción, una conciliación o una corrección «a nombre de otra persona» sin que la base lo frenara. Ahora la política exige también
--     `registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id())`, la misma condición que ya tienen 0129, 0132, 0133, 0135 y 0136. Tablas: `recepcion`,
--     `comprobante_de_proveedor`, `conciliacion`, `pago_de_comprobante`, `correccion_de_compra` (de 0037), `devolucion_a_proveedor` y `correccion_de_lo_recibido`.
--     Inventario previo (solo lectura): cada una la escribe un único repositorio de Compras, siempre con la persona del contexto firmado (`contexto.personaId`, y sin ella el
--     caso de uso devuelve SIN_PERMISO); ningún trabajo de fondo, script ni migración de datos inserta en ellas. El resto de las tablas con `registrado_por` ya lo exigía.
--  2. CAT-PUB-1 · la carta pública: la política `producto_publico_de_carta` del rol público dejaba ver un producto OCULTO (fila de `disponibilidad_de_producto` con
--     `oculto`); solo el lector (`ocultoPor`) lo filtraba. Se copia la regla en la base sin reimplementarla: la política de disponibilidad del rol público ya deja ver solo
--     las filas de la EMPRESA y de la SUCURSAL de la carta (nunca las de otro local), así que «hay una fila visible con `oculto`» es exactamente `ocultoPor(...) <> null`
--     (empresa gana; una fila `oculto = false` no tapa la de la empresa porque no cuenta). La paridad política = lector la fija
--     `test/integracion/carta-publica-oculto-paridad.test.ts`.
--
-- NO cambia ningún dato, columna ni privilegio (`ALTER POLICY`, en una sola sentencia por política: no hay instante sin política). Solo agrega condiciones a un WITH CHECK y a un USING:
-- lo que antes pasaba y ahora no es lo que NO debía pasar. Es reversible sin pérdida de datos: `migraciones/reversiones/0149_revertir_cerraduras_de_la_base.sql`.
-- DEPENDE de 0037 (Compras), 0044 (lectura pública de la carta), 0133/0136 (`devolucion_a_proveedor` y `correccion_de_lo_recibido` ya existen con su política de alta); se comprueba al empezar.

DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['recepcion', 'comprobante_de_proveedor', 'conciliacion', 'pago_de_comprobante', 'correccion_de_compra', 'devolucion_a_proveedor',
      'correccion_de_lo_recibido'] LOOP
    IF to_regclass('public.' || v_tabla) IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = v_tabla AND policyname = v_tabla || '_app_alta' AND cmd = 'INSERT'
    ) THEN
      RAISE EXCEPTION '0149 necesita % y su política %_app_alta (de 0037 o posterior) antes', v_tabla, v_tabla USING ERRCODE = '55000';
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'producto' AND policyname = 'producto_publico_de_carta'
  ) THEN
    RAISE EXCEPTION '0149 necesita la política producto_publico_de_carta de 0044 antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- =============================================================================================
-- 1. COM-17: el alta de Compras se hace SIENDO la persona que la registra
-- =============================================================================================
DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['recepcion', 'comprobante_de_proveedor', 'conciliacion', 'pago_de_comprobante', 'correccion_de_compra', 'devolucion_a_proveedor',
      'correccion_de_lo_recibido'] LOOP
    EXECUTE format(
      'ALTER POLICY %I ON %I WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()))',
      v_tabla || '_app_alta', v_tabla);
  END LOOP;
END
$$;

-- =============================================================================================
-- 2. CAT-PUB-1: el rol público no ve un producto oculto en la sucursal de la carta ni en la empresa
-- =============================================================================================
ALTER POLICY producto_publico_de_carta ON producto
  USING (
    activo AND seccion_de_carta_id IS NOT NULL AND clase_de_uso IN ('VENDIBLE', 'REVENTA')
    AND EXISTS (
      SELECT 1 FROM public.carta_publica c
       WHERE c.codigo = current_setting('app.codigo_de_carta', true) AND c.empresa_id = producto.empresa_id
    )
    -- Oculto: una fila de la empresa o de la sucursal de la carta con `oculto` (la política de disponibilidad del rol público ya excluye las de otros locales).
    AND NOT EXISTS (
      SELECT 1 FROM public.disponibilidad_de_producto d
       WHERE d.empresa_id = producto.empresa_id AND d.producto_id = producto.id AND d.oculto
    )
  );
