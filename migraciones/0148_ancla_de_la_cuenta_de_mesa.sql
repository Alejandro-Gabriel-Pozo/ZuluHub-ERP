-- 0148_ancla_de_la_cuenta_de_mesa: la base cierra la brecha entre la cuenta de una mesa y la mesa (AUD-AISL-1 / SAL-ANCLA-1). `cuenta_consumo.ancla_tipo/ancla_id` son opacos (solo una CHECK de forma y la única por ancla abierta, 0028): hasta hoy
-- solo el servidor garantiza que una cuenta anclada a `salon.mesa` apunte a una mesa de su misma empresa y sucursal, y ACTIVA; y desactivar una mesa lee «¿hay cuenta abierta?» y escribe después sin tomar nada (una cuenta que se abre entre las dos
-- deja una mesa inactiva con la cuenta abierta). Esta migración pone el cinturón en la base; el servidor conserva sus chequeos (`mesaDelAlcance`, `cuentaAbiertaPorAncla`).
--
-- QUÉ HACE (solo agrega: dos funciones y dos disparadores; no toca ninguna fila ni ninguna restricción):
--  1. `cuenta_consumo_ancla_de_mesa` (BEFORE INSERT o UPDATE de `ancla_tipo, ancla_id`): si la cuenta queda ABIERTA con `ancla_tipo = 'salon.mesa'`, la mesa tiene que existir en la misma empresa y en la MISMA sucursal que la cuenta
--     (`cuenta_ancla_mesa_inexistente`) y estar ACTIVA (`cuenta_ancla_mesa_inactiva`). Toma la fila de la mesa FOR SHARE: así serializa contra quien la desactiva. Las cuentas hijas de una división (`salon.parte`) y las demás anclas no se miran.
--  2. `mesa_sin_cuenta_abierta` (BEFORE UPDATE de `activa`, solo al pasar de activa a inactiva): rechaza (`mesa_con_cuenta_abierta`) si existe una cuenta ABIERTA anclada a esa mesa.
-- La carrera «desactivar la mesa» contra «abrir su cuenta»: o la cuenta ve la mesa ya inactiva (y se rechaza) o la desactivación ve la cuenta ya abierta (y se rechaza); con SERIALIZABLE la base aborta a uno (40001) y el reintento ve el estado nuevo.
--
-- REAPERTURA: no existe un camino que pase una cuenta de CERRADA o ANULADA a ABIERTA sin cambiar el ancla (el disparador `cuenta_validar_cambio`, 0028 y 0038, rechaza todo cambio de una cuenta resuelta: `cuenta_resuelta_congelada`), por eso el disparador del ancla
-- mira solo `ancla_tipo, ancla_id` y no `estado`; lo prueba `salon-ancla-de-la-cuenta.test.ts`. Si algún día se admite reabrir una cuenta, hay que sumar `estado` a la lista del disparador.
--
-- DATOS EXISTENTES: los disparadores rigen solo para escrituras NUEVAS. Esta migración NO toca lo que ya hay: al empezar cuenta (RAISE NOTICE, sin cambiar nada) las cuentas ABIERTAS ancladas a una mesa inexistente, de otra sucursal o inactiva, para que el
-- dueño las vea en el registro de la migración. La consulta de solo lectura equivalente está en el encabezado de la reversión.
-- Reversión: `migraciones/reversiones/0148_revertir_ancla_de_la_cuenta_de_mesa.sql` (quita los dos disparadores y las dos funciones; no pierde ningún dato).
-- DEPENDE de 0028 (`cuenta_consumo`) y 0038 (`mesa`); se comprueba al empezar. Probada por `test/integracion/salon-ancla-de-la-cuenta.test.ts` y `salon-ancla-migracion.test.ts`.

DO $$
DECLARE
  v_rotas bigint;
BEGIN
  IF to_regclass('public.cuenta_consumo') IS NULL OR to_regclass('public.mesa') IS NULL THEN
    RAISE EXCEPTION '0148 necesita 0028 y 0038 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.cuenta_consumo_ancla_de_mesa()') IS NOT NULL OR to_regprocedure('public.mesa_sin_cuenta_abierta()') IS NOT NULL THEN
    RAISE EXCEPTION '0148: los disparadores ya existen; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_rotas
    FROM public.cuenta_consumo c
    LEFT JOIN public.mesa m ON m.id = c.ancla_id AND m.empresa_id = c.empresa_id
   WHERE c.estado = 'ABIERTA' AND c.ancla_tipo = 'salon.mesa'
     AND (m.id IS NULL OR m.sucursal_id <> c.sucursal_id OR NOT m.activa);
  IF v_rotas > 0 THEN
    RAISE NOTICE '0148: hay % cuenta(s) ABIERTA(S) con ancla de mesa inexistente, de otra sucursal o de mesa inactiva; la migración NO las toca (los disparadores rigen solo para escrituras nuevas)', v_rotas;
  ELSE
    RAISE NOTICE '0148: ninguna cuenta abierta con ancla de mesa inválida';
  END IF;
END
$$;

CREATE FUNCTION cuenta_consumo_ancla_de_mesa() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_sucursal uuid;
  v_activa boolean;
BEGIN
  IF NEW.ancla_tipo IS DISTINCT FROM 'salon.mesa' OR NEW.estado <> 'ABIERTA' THEN
    RETURN NEW;
  END IF;
  -- Un ancla sin id la rechaza la CHECK `cuenta_ancla_completa_ck` (este disparador corre antes que las CHECK): no se le adelanta con otro error.
  IF NEW.ancla_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- Un UPDATE que no cambia el ancla (por ejemplo, el que mueve el total) no vuelve a validarla.
  IF TG_OP = 'UPDATE' AND NEW.ancla_tipo IS NOT DISTINCT FROM OLD.ancla_tipo AND NEW.ancla_id IS NOT DISTINCT FROM OLD.ancla_id THEN
    RETURN NEW;
  END IF;
  SELECT m.sucursal_id, m.activa INTO v_sucursal, v_activa
    FROM public.mesa m WHERE m.id = NEW.ancla_id AND m.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND OR v_sucursal <> NEW.sucursal_id THEN
    RAISE EXCEPTION 'la cuenta de una mesa tiene que apuntar a una mesa de su misma sucursal'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_ancla_mesa_inexistente';
  END IF;
  IF NOT v_activa THEN
    RAISE EXCEPTION 'la mesa de la cuenta está desactivada'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_ancla_mesa_inactiva';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER cuenta_consumo_ancla_de_mesa BEFORE INSERT OR UPDATE OF ancla_tipo, ancla_id ON cuenta_consumo
  FOR EACH ROW EXECUTE FUNCTION cuenta_consumo_ancla_de_mesa();

CREATE FUNCTION mesa_sin_cuenta_abierta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.cuenta_consumo c
     WHERE c.empresa_id = OLD.empresa_id AND c.ancla_tipo = 'salon.mesa' AND c.ancla_id = OLD.id AND c.estado = 'ABIERTA'
  ) THEN
    RAISE EXCEPTION 'una mesa con una cuenta abierta no se desactiva'
      USING ERRCODE = '23514', CONSTRAINT = 'mesa_con_cuenta_abierta';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER mesa_sin_cuenta_abierta BEFORE UPDATE OF activa ON mesa
  FOR EACH ROW WHEN (OLD.activa AND NOT NEW.activa) EXECUTE FUNCTION mesa_sin_cuenta_abierta();
