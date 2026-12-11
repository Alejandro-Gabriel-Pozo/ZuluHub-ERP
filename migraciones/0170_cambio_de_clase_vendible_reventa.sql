-- 0170_cambio_de_clase_vendible_reventa: la clase de un producto puede pasar de VENDIBLE a REVENTA y de REVENTA a VENDIBLE, y SOLO eso, y solo si nada está atado al producto
-- (decisión del dueño, 11/12/2026, «Sí, aprobadas las tres»: (1) solo se cambia un producto sin stock ni historia atada; (2) lo hace quien ya puede editar productos, alcance total, sin
-- permiso nuevo; (3) al pasar a REVENTA el control de stock NO se activa solo). Antes (0025, K1) la clase era inmutable; el resto de las clases (materia prima, insumo, elaborado) lo sigue siendo.
--
-- Qué cambia:
--  1. `producto_clase_atada(empresa, producto)`: devuelve el primer motivo por el que un producto no puede cambiar de clase, o NULL si nada lo ata. Una sola regla, en la base: el caso de uso
--     no la repite (los módulos de stock, compras, ventas y producción no se leen entre sí: lo hace la base, que ve todas las tablas). Motivos (en este orden): STOCK, RECETA, CONSUMO_DE_OPCION,
--     COMPRAS, PRODUCCION, CUENTA_ABIERTA.
--  2. `producto_validar()` (reemplazo de 0025): la clase sigue siendo inmutable salvo VENDIBLE <-> REVENTA, y ese cambio exige `producto_clase_atada` = NULL. Antes de mirar, toma el producto
--     `FOR UPDATE`: quien inserte algo atado (una oferta, un artículo, una línea de cuenta, un consumo) lo hace con una clave foránea que toma `FOR KEY SHARE` sobre este mismo producto, y
--     ese bloqueo y el `FOR UPDATE` se excluyen: o la fila atada entra antes y este cambio la ve, o entra después y ve la clase nueva. Sin esto, dos transacciones a la vez dejarían un producto
--     cambiado con algo atado que ninguna de las dos vio. Falla con `producto_clase_con_dependencias` (23514) y el motivo en DETAIL.
--     Quién entra en esa exclusión: las INSERCIONES con clave foránea al producto (oferta, presentación, líneas de compra, orden de producción, composición, consumo de una opción) y los casos de uso
--     de stock que activan un artículo o guardan una receta, que leen el producto con `FOR SHARE` (`bloquearCompartido`, que también choca con el `FOR UPDATE`). NO entra la línea de una cuenta de ventas:
--     `linea_cuenta.producto_id` es opaco (sin clave foránea) y `agregarLinea` cotiza sin bloquear el producto. Es un riesgo RESIDUAL declarado: una línea agregada en el mismo instante en que alguien
--     cambia la clase puede quedar en una cuenta abierta con el `controla_stock` congelado bajo la clase anterior (la venta vale igual: las dos clases venden y la línea guarda su alícuota y su precio).
--  3. `GRANT UPDATE (clase_de_uso) ON producto TO pedernal_app` (0025 no lo daba). El trigger es la cerradura: sin él, cualquier UPDATE de la clase fallaría igual que antes.
--
-- NO migra datos ni agrega tablas o columnas: es compatible hacia atrás (aplicarla no cambia ningún producto) y reversible sin pérdida:
-- `migraciones/reversiones/0170_revertir_cambio_de_clase_vendible_reventa.sql`. Mientras exista algún producto cuya clase cambió, revertir solo deja de PERMITIR nuevos cambios (no toca los hechos).
-- El comentario K1 de 0025 («la clase no cambia después del alta») queda desactualizado, pero 0025 está sellada y no se edita: la regla vigente es esta.
--
-- Reglas de esta migración (las mismas de 0001 a 0168): toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`; ninguna es SECURITY DEFINER (corre con los
-- permisos y la RLS de quien cambia la clase: solo ve lo de SU empresa, y además filtra por `empresa_id`). Nadie recibe DELETE ni TRUNCATE.
-- DEPENDE de 0025, 0030, 0033, 0037, 0028, 0065 y 0066; se comprueba al empezar.

DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['producto', 'articulo_de_stock', 'renglon_de_movimiento', 'conteo_registro', 'composicion', 'componente_de_composicion',
      'consumo_de_opcion', 'version_de_opcion', 'oferta_de_proveedor', 'presentacion_de_producto', 'linea_de_orden', 'linea_de_recepcion', 'linea_de_comprobante',
      'orden_de_produccion', 'cuenta_consumo', 'linea_cuenta'] LOOP
    IF to_regclass('public.' || v_tabla) IS NULL THEN
      RAISE EXCEPTION '0170 necesita la tabla % (de 0025 a 0066) antes', v_tabla USING ERRCODE = '55000';
    END IF;
  END LOOP;
  IF to_regprocedure('public.producto_validar()') IS NULL THEN
    RAISE EXCEPTION '0170 necesita producto_validar() de 0025 antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- 1. Qué ata a un producto a su clase. NULL = nada lo ata.
-- ---------------------------------------------------------------------------------------------
-- VOLATILE a propósito (no STABLE ni IMMUTABLE), por defensa: una función STABLE usa la foto (snapshot) de la sentencia que la llama; VOLATILE toma una foto nueva en cada consulta interna
-- (READ COMMITTED) y ve siempre lo confirmado hasta ese instante, sin depender de DESDE DÓNDE la llamen. Hoy la llama `producto_validar` DESPUÉS de esperar su `FOR UPDATE`, en una sentencia
-- propia con foto nueva, así que con STABLE también andaría (medido: la prueba de concurrencia pasa igual); VOLATILE evita que un cambio futuro (llamarla dentro de la misma sentencia del
-- UPDATE, por ejemplo) reabra la carrera sin que nadie lo note. Lo prueba `test/integracion/producto-cambio-de-clase-migracion.test.ts` (la carrera en los dos órdenes).
CREATE FUNCTION producto_clase_atada(p_empresa uuid, p_producto uuid) RETURNS text LANGUAGE plpgsql VOLATILE
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  -- Stock: un artículo de stock activo, o con movimientos o conteos (el saldo sale de los movimientos).
  IF EXISTS (
       SELECT 1 FROM public.articulo_de_stock a
        WHERE a.empresa_id = p_empresa AND a.producto_id = p_producto
          AND (a.activo
               OR EXISTS (SELECT 1 FROM public.renglon_de_movimiento r WHERE r.empresa_id = a.empresa_id AND r.articulo_id = a.id)
               OR EXISTS (SELECT 1 FROM public.conteo_registro c WHERE c.empresa_id = a.empresa_id AND c.articulo_id = a.id))) THEN
    RETURN 'STOCK';
  END IF;
  -- Receta: la vigente (la de mayor número de cada ámbito) con componentes, o cualquier versión de la que salió un movimiento de stock.
  IF EXISTS (
       SELECT 1 FROM public.composicion c
        WHERE c.empresa_id = p_empresa AND c.producto_id = p_producto
          AND (EXISTS (SELECT 1 FROM public.renglon_de_movimiento r WHERE r.empresa_id = c.empresa_id AND r.composicion_id = c.id)
               OR (c.numero = (SELECT max(c2.numero) FROM public.composicion c2
                                WHERE c2.empresa_id = c.empresa_id AND c2.producto_id = c.producto_id AND c2.sucursal_id IS NOT DISTINCT FROM c.sucursal_id)
                   AND EXISTS (SELECT 1 FROM public.componente_de_composicion k WHERE k.empresa_id = c.empresa_id AND k.composicion_id = c.id)))) THEN
    RETURN 'RECETA';
  END IF;
  -- Consumo de una opción: lo que consume la versión vigente (la de mayor número) de alguna opción.
  IF EXISTS (
       SELECT 1 FROM public.consumo_de_opcion co
         JOIN public.version_de_opcion v ON v.id = co.version_de_opcion_id AND v.empresa_id = co.empresa_id
        WHERE co.empresa_id = p_empresa AND co.insumo_id = p_producto
          AND v.numero = (SELECT max(v2.numero) FROM public.version_de_opcion v2 WHERE v2.empresa_id = v.empresa_id AND v2.opcion_id = v.opcion_id)) THEN
    RETURN 'CONSUMO_DE_OPCION';
  END IF;
  -- Compras: cualquier presentación, oferta de proveedor, línea de orden, de recepción o de comprobante de proveedor.
  IF EXISTS (SELECT 1 FROM public.oferta_de_proveedor x WHERE x.empresa_id = p_empresa AND x.producto_id = p_producto)
     OR EXISTS (SELECT 1 FROM public.presentacion_de_producto x WHERE x.empresa_id = p_empresa AND x.producto_id = p_producto)
     OR EXISTS (SELECT 1 FROM public.linea_de_orden x WHERE x.empresa_id = p_empresa AND x.producto_id = p_producto)
     OR EXISTS (SELECT 1 FROM public.linea_de_recepcion x WHERE x.empresa_id = p_empresa AND x.producto_id = p_producto)
     OR EXISTS (SELECT 1 FROM public.linea_de_comprobante x WHERE x.empresa_id = p_empresa AND x.producto_id = p_producto) THEN
    RETURN 'COMPRAS';
  END IF;
  -- Producción: una orden abierta.
  IF EXISTS (SELECT 1 FROM public.orden_de_produccion o WHERE o.empresa_id = p_empresa AND o.producto_id = p_producto AND o.estado = 'ABIERTA') THEN
    RETURN 'PRODUCCION';
  END IF;
  -- Ventas: una cuenta abierta con una línea vigente del producto (lo cerrado conserva sus datos congelados y no ata).
  IF EXISTS (
       SELECT 1 FROM public.linea_cuenta l
         JOIN public.cuenta_consumo cu ON cu.id = l.cuenta_id AND cu.empresa_id = l.empresa_id
        WHERE l.empresa_id = p_empresa AND l.producto_id = p_producto AND l.estado = 'VIGENTE' AND cu.estado = 'ABIERTA') THEN
    RETURN 'CUENTA_ABIERTA';
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION producto_clase_atada(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION producto_clase_atada(uuid, uuid) TO pedernal_app;   -- nadie más (el rol público no la ejecuta)

-- ---------------------------------------------------------------------------------------------
-- 2. Producto: lo que no cambia (unidad base, dimensión, tipo, empresa, id) y la clase, que solo cambia entre VENDIBLE y REVENTA y sin nada atado.
--    Es el cuerpo de 0025 con el bloque de la clase reemplazado; el resto (el paso exacto) no cambia.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION producto_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factor_venta bigint;
  v_factor_base bigint;
  v_atada text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.clase_de_uso IS DISTINCT FROM OLD.clase_de_uso THEN
      IF NOT (OLD.clase_de_uso IN ('VENDIBLE', 'REVENTA') AND NEW.clase_de_uso IN ('VENDIBLE', 'REVENTA')) THEN
        RAISE EXCEPTION 'la clase de un producto solo cambia entre vendible y reventa'
          USING ERRCODE = '23514', CONSTRAINT = 'producto_clase_de_uso_inmutable';
      END IF;
      -- Excluye a quien inserta algo atado a este producto (su clave foránea toma FOR KEY SHARE): ver el encabezado.
      PERFORM 1 FROM public.producto p WHERE p.id = OLD.id AND p.empresa_id = OLD.empresa_id FOR UPDATE;
      v_atada := public.producto_clase_atada(OLD.empresa_id, OLD.id);
      IF v_atada IS NOT NULL THEN
        RAISE EXCEPTION 'el producto tiene datos atados a su clase'
          USING ERRCODE = '23514', CONSTRAINT = 'producto_clase_con_dependencias', DETAIL = v_atada;
      END IF;
    END IF;
    IF NEW.unidad_base_id IS DISTINCT FROM OLD.unidad_base_id OR NEW.dimension IS DISTINCT FROM OLD.dimension THEN
      RAISE EXCEPTION 'la unidad base de un producto no cambia después del alta'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_unidad_inmutable';
    END IF;
    IF NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'el tipo, la empresa y el id de un producto no cambian'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_identidad_inmutable';
    END IF;
  END IF;
  -- El paso, llevado a la unidad base, tiene que caber exacto en 4 decimales: así toda cantidad válida convierte exacta (162, 166).
  SELECT factor_a_base INTO v_factor_venta FROM public.unidad_de_medida WHERE id = NEW.unidad_de_venta_id;
  SELECT factor_a_base INTO v_factor_base FROM public.unidad_de_medida WHERE id = NEW.unidad_base_id;
  IF v_factor_venta IS NOT NULL AND v_factor_base IS NOT NULL THEN
    -- `paso_minimo * 10000` es entero (4 decimales): el paso en base es `paso * v_factor_venta / v_factor_base`.
    IF ((NEW.paso_minimo * 10000) * v_factor_venta) % v_factor_base <> 0
       OR NEW.paso_minimo * v_factor_venta / v_factor_base >= 100000000000000 THEN
      RAISE EXCEPTION 'el paso mínimo no se puede llevar exacto a la unidad base con 4 decimales'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_paso_no_exacto';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. La aplicación puede escribir la clase (el disparador decide si vale).
-- ---------------------------------------------------------------------------------------------
GRANT UPDATE (clase_de_uso) ON producto TO pedernal_app;
