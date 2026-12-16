-- 0194_compras_devoluciones_frenan_anulacion_y_correccion: una compra con devoluciones vigentes no se anula y lo recibido de una línea no baja de lo devuelto (DEC-COM-190).
-- Es ADITIVA: ninguna tabla ni columna nueva (sin UUID v7 que decidir), un disparador nuevo y dos funciones que se REEMPLAZAN con su cuerpo de siempre más una sola línea cada una:
--  * `compras_recepcion_con_devoluciones` (disparador nuevo en `recepcion`): pasar a ANULADA una compra con una devolución CONFIRMADA sobre alguna de sus líneas falla
--    (`recepcion_con_devoluciones`). Antes nada lo miraba: la anulación espejaba su entrada de stock entera y la devolución ya había sacado una parte (compra de 10, devolución de 5,
--    anulación = −15). Se anula primero la devolución (que espeja su salida) y después la compra.
--  * `compras_linea_de_devolucion_valida` (0084): idéntica, salvo que la fila de la compra se toma `FOR SHARE`. Una anulación a la vez (`FOR UPDATE` sobre esa fila) y una devolución se
--    serializan: o gana la anulación y la devolución ve la compra ANULADA, o gana la devolución y la anulación espera y la ve.
--  * `correccion_de_lo_recibido_aplicar` (0098): idéntica, más un chequeo: la cantidad nueva no baja de lo devuelto vigente de la línea (`correccion_excede_lo_devuelto`), con el mismo
--    molde que el tope de lo conciliado.
-- Su reversión es `migraciones/reversiones/0194_revertir_compras_devoluciones_frenan_anulacion_y_correccion.sql`: no pierde datos (solo quita el disparador y vuelve las dos funciones a su cuerpo anterior).
-- Datos existentes: una compra que ya está ANULADA con una devolución vigente (el estado que esta regla evita) NO se toca: el disparador mira solo la transición a ANULADA.

-- La compra no pasa a ANULADA con devoluciones vigentes: la base lo cumple aunque el caso de uso lo olvide.
CREATE FUNCTION compras_recepcion_con_devoluciones() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ANULADA' AND OLD.estado <> 'ANULADA' AND EXISTS (
       SELECT 1 FROM public.linea_de_devolucion l
         JOIN public.devolucion_a_proveedor d ON d.id = l.devolucion_id AND d.empresa_id = l.empresa_id
        WHERE l.empresa_id = NEW.empresa_id AND l.recepcion_id = NEW.id AND d.estado = 'CONFIRMADA') THEN
    RAISE EXCEPTION 'la compra tiene devoluciones vigentes: anular antes las devoluciones' USING ERRCODE = '23514', CONSTRAINT = 'recepcion_con_devoluciones';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER recepcion_con_devoluciones BEFORE UPDATE ON recepcion FOR EACH ROW EXECUTE FUNCTION compras_recepcion_con_devoluciones();

-- Devolución: el cuerpo de 0084, con la fila de la compra tomada FOR SHARE.
CREATE OR REPLACE FUNCTION compras_linea_de_devolucion_valida() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_proveedor uuid;
  v_estado_recepcion text;
  v_proveedor_recepcion uuid;
  v_producto_linea uuid;
  v_producto_articulo uuid;
  v_recibida numeric;
  v_devuelta numeric;
BEGIN
  IF NEW.recepcion_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT d.proveedor_id INTO v_proveedor FROM public.devolucion_a_proveedor d WHERE d.id = NEW.devolucion_id AND d.empresa_id = NEW.empresa_id;
  SELECT r.estado, r.proveedor_id INTO v_estado_recepcion, v_proveedor_recepcion FROM public.recepcion r WHERE r.id = NEW.recepcion_id AND r.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_recepcion IS DISTINCT FROM 'CONFIRMADA' THEN
    RAISE EXCEPTION 'solo se devuelve de una recepción confirmada' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_recepcion_no_confirmada';
  END IF;
  IF v_proveedor_recepcion IS DISTINCT FROM v_proveedor THEN
    RAISE EXCEPTION 'la recepción de origen no es del proveedor de la devolución' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_otro_proveedor';
  END IF;
  SELECT l.producto_id INTO v_producto_linea FROM public.linea_de_recepcion l WHERE l.empresa_id = NEW.empresa_id AND l.recepcion_id = NEW.recepcion_id AND l.numero = NEW.linea_de_recepcion;
  SELECT a.producto_id INTO v_producto_articulo FROM public.articulo_de_stock a WHERE a.id = NEW.articulo_id AND a.empresa_id = NEW.empresa_id;
  IF v_producto_linea IS DISTINCT FROM v_producto_articulo THEN
    RAISE EXCEPTION 'el artículo devuelto no es el de la línea recibida' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_otro_producto';
  END IF;
  -- Se bloquea el saldo de la línea recibida: dos devoluciones de la misma línea a la vez se serializan.
  SELECT s.cantidad_recibida INTO v_recibida FROM public.saldo_de_linea_de_recepcion s
   WHERE s.empresa_id = NEW.empresa_id AND s.recepcion_id = NEW.recepcion_id AND s.numero = NEW.linea_de_recepcion FOR UPDATE;
  SELECT coalesce(sum(l.cantidad), 0) INTO v_devuelta
    FROM public.linea_de_devolucion l JOIN public.devolucion_a_proveedor d ON d.id = l.devolucion_id AND d.empresa_id = l.empresa_id
   WHERE l.empresa_id = NEW.empresa_id AND l.recepcion_id = NEW.recepcion_id AND l.linea_de_recepcion = NEW.linea_de_recepcion AND d.estado = 'CONFIRMADA';
  IF v_devuelta + NEW.cantidad > v_recibida THEN
    RAISE EXCEPTION 'lo devuelto supera lo recibido (% de %)', v_devuelta + NEW.cantidad, v_recibida USING ERRCODE = '23514', CONSTRAINT = 'devolucion_excede_lo_recibido';
  END IF;
  RETURN NEW;
END
$$;

-- Corrección de lo recibido: el cuerpo de 0098, más el tope de lo devuelto.
CREATE OR REPLACE FUNCTION correccion_de_lo_recibido_aplicar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_filas integer;
  v_ultimo integer;
  v_producto uuid;
  v_renglones integer;
  v_renglon record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.recepcion r
     WHERE r.id = NEW.recepcion_id AND r.empresa_id = NEW.empresa_id AND r.estado = 'CONFIRMADA' AND r.nivel = 'RECEPCION_SEPARADA'
  ) THEN
    RAISE EXCEPTION 'solo se corrige lo recibido de una recepción separada confirmada' USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_lo_recibido_recepcion_ck';
  END IF;
  -- Serializa las correcciones de la línea (y las conciliaciones, que escriben el mismo saldo): lo que sigue ve lo ya confirmado.
  PERFORM 1 FROM public.saldo_de_linea_de_recepcion s
   WHERE s.empresa_id = NEW.empresa_id AND s.recepcion_id = NEW.recepcion_id AND s.numero = NEW.linea FOR UPDATE;
  -- Sin saltos: cada corrección es la siguiente de la cadena de su línea.
  SELECT coalesce(max(c.numero), 0) INTO v_ultimo FROM public.correccion_de_lo_recibido c
   WHERE c.empresa_id = NEW.empresa_id AND c.recepcion_id = NEW.recepcion_id AND c.linea = NEW.linea AND c.id <> NEW.id;
  IF NEW.numero <> v_ultimo + 1 THEN
    RAISE EXCEPTION 'la corrección no es la siguiente de la línea' USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_lo_recibido_numero_seguido_ck';
  END IF;
  -- El movimiento de stock: de esta corrección, del sentido que dice el signo, con UN renglón del producto de la línea, en un depósito donde entró la línea y por la diferencia exacta.
  IF NOT EXISTS (
    SELECT 1 FROM public.movimiento_de_stock m
     WHERE m.id = NEW.movimiento_id AND m.empresa_id = NEW.empresa_id AND m.origen_tipo = 'CORRECCION_DE_RECEPCION' AND m.origen_id = NEW.id
       AND m.motivo = 'CORRECCION_DE_RECEPCION'
       AND m.clase = CASE WHEN NEW.cantidad_nueva > NEW.cantidad_anterior THEN 'ENTRADA' ELSE 'SALIDA' END
  ) THEN
    RAISE EXCEPTION 'la corrección necesita su movimiento de stock, con ella como origen' USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_lo_recibido_movimiento_ck';
  END IF;
  SELECT l.producto_id INTO v_producto FROM public.linea_de_recepcion l
   WHERE l.empresa_id = NEW.empresa_id AND l.recepcion_id = NEW.recepcion_id AND l.numero = NEW.linea;
  SELECT count(*) INTO v_renglones FROM public.renglon_de_movimiento r WHERE r.empresa_id = NEW.empresa_id AND r.movimiento_id = NEW.movimiento_id;
  SELECT r.cantidad, r.deposito_id, a.producto_id INTO v_renglon
    FROM public.renglon_de_movimiento r
    JOIN public.articulo_de_stock a ON a.id = r.articulo_id AND a.empresa_id = r.empresa_id
   WHERE r.empresa_id = NEW.empresa_id AND r.movimiento_id = NEW.movimiento_id
   LIMIT 1;
  IF v_renglones <> 1 OR v_renglon.producto_id IS DISTINCT FROM v_producto
     OR v_renglon.cantidad <> NEW.cantidad_nueva - NEW.cantidad_anterior
     OR NOT EXISTS (
       SELECT 1 FROM public.entrada_de_linea_de_recepcion e
        WHERE e.empresa_id = NEW.empresa_id AND e.recepcion_id = NEW.recepcion_id AND e.linea = NEW.linea AND e.deposito_id = v_renglon.deposito_id) THEN
    RAISE EXCEPTION 'el movimiento de la corrección no es la diferencia de esa línea en su depósito' USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_lo_recibido_renglon_ck';
  END IF;
  -- Lo recibido no baja de lo devuelto al proveedor y vigente de esa línea (con el saldo ya bloqueado arriba, una devolución a la vez espera): primero se anula la devolución.
  IF NEW.cantidad_nueva < (
       SELECT coalesce(sum(l.cantidad), 0)
         FROM public.linea_de_devolucion l
         JOIN public.devolucion_a_proveedor d ON d.id = l.devolucion_id AND d.empresa_id = l.empresa_id
        WHERE l.empresa_id = NEW.empresa_id AND l.recepcion_id = NEW.recepcion_id AND l.linea_de_recepcion = NEW.linea AND d.estado = 'CONFIRMADA') THEN
    RAISE EXCEPTION 'lo recibido quedaría por debajo de lo devuelto' USING ERRCODE = '23514', CONSTRAINT = 'correccion_excede_lo_devuelto';
  END IF;
  UPDATE public.saldo_de_linea_de_recepcion s SET cantidad_recibida = NEW.cantidad_nueva
   WHERE s.empresa_id = NEW.empresa_id AND s.recepcion_id = NEW.recepcion_id AND s.numero = NEW.linea
     AND s.cantidad_recibida = NEW.cantidad_anterior AND s.cantidad_asignada <= NEW.cantidad_nueva;
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  IF v_filas <> 1 THEN
    RAISE EXCEPTION 'lo recibido ya cambió o quedaría por debajo de lo conciliado' USING ERRCODE = '23514', CONSTRAINT = 'correccion_excede_lo_conciliado';
  END IF;
  RETURN NEW;
END
$$;
