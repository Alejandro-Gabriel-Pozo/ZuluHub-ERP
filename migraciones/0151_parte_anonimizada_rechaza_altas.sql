-- 0151_parte_anonimizada_rechaza_altas: una persona ANONIMIZADA no admite altas nuevas atadas a ella en Compras, Ventas ni en las fichas del proveedor (DEC-CLI-003, 06/12/2026; PR-CLI-ANONIMIZAR, PR-2).
-- El libro de saldos, la cuenta corriente de clientes, los pagos a cuenta y los reintegros ya lo rechazaban (0092, 0106, 0133, 0136); las demás tablas con clave foránea a `parte` NO: una orden de compra, un
-- comprobante, una recepción, una devolución, una oferta, la ficha de compra del proveedor o un ticket podían entrar DESPUÉS de anonimizar, y una persona anonimizada quedaba con operaciones pendientes. Previene
-- justamente eso: la base impide el estado inválido, sin depender de que el código lo recuerde.
--
-- QUÉ HACE: una función genérica de validación (`parte_anonimizada_rechaza_alta`) y un disparador BEFORE por tabla (con «_0_» al principio del nombre: corren por orden alfabético y este va primero; un disparador futuro con un nombre menor lo precedería: por eso la prueba rechaza por tabla), en `orden_de_compra` (alta y cambio de proveedor), `comprobante_de_proveedor`, `recepcion`,
-- `devolucion_a_proveedor`, `oferta_de_proveedor`, `ficha_de_compra_del_proveedor` y `ticket` (cliente cargado; nace con el ticket y no cambia). Cada uno lee la parte con una lectura plana y luego con `FOR SHARE` (una anonimización
-- que llega a la vez espera a esta alta o la encuentra ya anonimizada; bajo SERIALIZABLE, además, el detector ve el cruce y reintenta) y rechaza con `23514` y la restricción `<tabla>_parte_anonimizada`. Si la
-- parte no existe NO rechaza acá: lo hace la clave foránea. NO cambia ninguna tabla, columna ni dato: solo agrega funciones y disparadores; el código de antes sigue andando igual.
-- Se parte del molde de 0092 con una diferencia que importa: la lectura plana va PRIMERO (ver la función).
-- LÍMITE: solo una alta en READ COMMITTED que confirma mientras una anonimización SERIALIZABLE espera su bloqueo escapa (la foto de la anonimización es anterior); la aplicación escribe siempre en SERIALIZABLE. Cerrarlo es una regla de CI
-- (que ninguna transacción que escribe use otro aislamiento) y es decisión del dueño.
-- NO toca el comprobante fiscal (`comprobante.receptor_parte_id` no tiene clave foránea y sus copias se conservan por obligación fiscal) ni la caja (no guarda a la persona).
-- Reversión: `migraciones/reversiones/0151_revertir_parte_anonimizada_rechaza_altas.sql` (borra los disparadores y la función; no pierde datos).
-- DEPENDE de 0034 (`parte`), 0037, 0066, 0084 (compras), 0028 y 0107 (ventas); se comprueba al empezar. Probada por `test/integracion/parte-anonimizada-rechaza-altas-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regclass('public.orden_de_compra') IS NULL OR to_regclass('public.comprobante_de_proveedor') IS NULL
     OR to_regclass('public.recepcion') IS NULL OR to_regclass('public.devolucion_a_proveedor') IS NULL OR to_regclass('public.oferta_de_proveedor') IS NULL
     OR to_regclass('public.ficha_de_compra_del_proveedor') IS NULL OR to_regclass('public.ticket') IS NULL THEN
    RAISE EXCEPTION '0151 necesita 0034, 0037, 0066, 0084, 0028 y 0107 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ticket'::regclass AND attname = 'cargado_a_parte_id' AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION '0151 necesita la columna ticket.cargado_a_parte_id de 0107' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'parte_anonimizada_rechaza_alta' AND pronamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'la función parte_anonimizada_rechaza_alta ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Argumentos del disparador: 1) la columna con la parte; 2) el nombre de la restricción con que se rechaza.
CREATE FUNCTION parte_anonimizada_rechaza_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_parte uuid;
  v_estado text;
BEGIN
  v_parte := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  IF v_parte IS NULL THEN
    RETURN NEW;                                      -- sin parte (un ticket sin cliente): nada que mirar
  END IF;
  -- Primero una lectura PLANA de la parte: bajo SERIALIZABLE deja el rastro que el detector necesita para ver el cruce con una anonimización que llega a la vez (un `FOR SHARE` solo no lo deja: sin esto la
  -- alta podía confirmarse con la anonimización ya en curso y la persona quedaba anonimizada con una orden pendiente). Distingue «no existe» (lo rechaza la clave foránea) de «anonimizada».
  SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  -- Después, FOR SHARE: una anonimización concurrente (UPDATE de `parte.estado`) espera a esta alta. Una anonimizada no se puede bloquear (la política de UPDATE de `parte` la excluye): no hace falta.
  IF v_estado <> 'ANONIMIZADA' THEN
    PERFORM 1 FROM public.parte p WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id FOR SHARE;
  END IF;
  IF v_estado = 'ANONIMIZADA' THEN
    RAISE EXCEPTION 'una parte anonimizada no admite altas nuevas' USING ERRCODE = '23514', CONSTRAINT = TG_ARGV[1];
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER _0_parte_anonimizada_orden BEFORE INSERT ON orden_de_compra FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'orden_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_orden_cambio BEFORE UPDATE OF proveedor_id ON orden_de_compra FOR EACH ROW
  WHEN (NEW.proveedor_id IS DISTINCT FROM OLD.proveedor_id)
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'orden_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_cp BEFORE INSERT ON comprobante_de_proveedor FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'cp_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_recepcion BEFORE INSERT ON recepcion FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'recepcion_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_devolucion BEFORE INSERT ON devolucion_a_proveedor FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'devolucion_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_oferta BEFORE INSERT ON oferta_de_proveedor FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('proveedor_id', 'oferta_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_ficha_de_compra BEFORE INSERT ON ficha_de_compra_del_proveedor FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('parte_id', 'ficha_de_compra_parte_anonimizada');
CREATE TRIGGER _0_parte_anonimizada_ticket BEFORE INSERT ON ticket FOR EACH ROW
  EXECUTE FUNCTION parte_anonimizada_rechaza_alta('cargado_a_parte_id', 'ticket_parte_anonimizada');

REVOKE ALL ON FUNCTION parte_anonimizada_rechaza_alta() FROM PUBLIC;
