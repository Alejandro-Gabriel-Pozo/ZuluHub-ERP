-- 0134_salida_de_dinero_con_rubro_y_sucursal: la «Salida de dinero» de Caja (un gasto pagado sin factura ni proveedor) queda imputada a un RUBRO de gasto y a una SUCURSAL del gasto (Compras, tramo GS-CAJA;
-- decisiones del dueño del 04/12/2026), para que el informe de gasto por rubro y sucursal no quede incompleto. La salida sigue siendo un acto de Caja: NO se crea ningún gasto de Compras.
--
-- ADITIVA y compatible hacia atrás: dos columnas NULLABLES en `movimiento_de_dinero` (el código de antes las ignora y escribe como siempre) y restricciones que no tocan ninguna fila ya guardada.
--  * `rubro_id`: el rubro del gasto (`rubro_de_gasto`, 0129). Clave foránea COMPUESTA con la empresa: un rubro de otra empresa no entra.
--  * `sucursal_imputada_id`: la sucursal a la que se imputa el gasto. NULA = la sucursal de la caja (`sucursal_id`), que es lo que dicen todas las filas viejas. Clave foránea compuesta con la empresa.
--  * Solo una SALIDA lleva imputación (`movimiento_de_dinero_imputacion_ck`); la sucursal imputada solo viaja con su rubro.
--  * Rubro por categoría (dueño): `GASTO_MENOR` y `OTRO` LO LLEVAN (`movimiento_de_dinero_rubro_obligatorio_ck`, NOT VALID: rige para las filas NUEVAS y NO se valida contra las viejas, que quedan «sin rubro»; este
--    script no hace VALIDATE, y no se hace nunca sin una decisión del dueño); en las otras cuatro categorías NO SE ADMITE (`movimiento_de_dinero_rubro_admitido_ck`, que sí vale para todo lo guardado: ninguna fila vieja tiene rubro).
--  * Un rubro DESACTIVADO no entra en una salida nueva (`movimiento_de_dinero_rubro_inactivo`): el rubro se toma FOR SHARE, así desactivarlo y usarlo a la vez se serializan (una de las dos gana y nunca queda una
--    salida con un rubro inactivo). Mismo patrón que `linea_de_comprobante_rubro_activo` (0129).
--  * El acto sigue siendo de SOLO INSERCIÓN (`movimiento_de_dinero_solo_insercion`, 0091): la imputación de una salida no se edita ni se borra; se corrige con el registro espejo de anulación de su egreso.
--  * PRIVILEGIOS: el rol de la aplicación recibe INSERT de las dos columnas nuevas, por columna (la lectura ya es de toda la tabla). La seguridad por fila (RLS por empresa) no cambia.
-- Reversión aparte y revisada: `migraciones/reversiones/0134_revertir_salida_de_dinero_con_rubro_y_sucursal.sql`. FRENA si hay filas con rubro o con sucursal imputada (perderlas es perder el gasto imputado).
-- DEPENDE de 0091 (el acto), 0114 (su forma vigente) y 0129 (los rubros); se comprueba al empezar. Probada por `test/integracion/caja-salida-con-rubro-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.movimiento_de_dinero') IS NULL OR to_regclass('public.rubro_de_gasto') IS NULL OR to_regclass('public.sucursal') IS NULL THEN
    RAISE EXCEPTION '0134 necesita 0091 (el acto movimiento de dinero) y 0129 (los rubros de gasto) aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'movimiento_de_dinero' AND column_name IN ('rubro_id', 'sucursal_imputada_id')) THEN
    RAISE EXCEPTION '0134: rubro_id o sucursal_imputada_id ya existen en movimiento_de_dinero (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE movimiento_de_dinero
  ADD COLUMN rubro_id uuid,
  ADD COLUMN sucursal_imputada_id uuid;

ALTER TABLE movimiento_de_dinero
  ADD CONSTRAINT movimiento_de_dinero_rubro_fkey
    FOREIGN KEY (rubro_id, empresa_id) REFERENCES rubro_de_gasto (id, empresa_id),
  ADD CONSTRAINT movimiento_de_dinero_sucursal_imputada_fkey
    FOREIGN KEY (sucursal_imputada_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  -- Solo una SALIDA se imputa; y la sucursal imputada viaja con su rubro (sin rubro no hay imputación que repartir).
  ADD CONSTRAINT movimiento_de_dinero_imputacion_ck CHECK (
    (rubro_id IS NULL AND sucursal_imputada_id IS NULL) OR (sentido = 'SALIDA' AND rubro_id IS NOT NULL)
  ),
  -- El rubro solo existe en las dos categorías de gasto. Vale para todo lo guardado: ninguna fila vieja tiene rubro.
  ADD CONSTRAINT movimiento_de_dinero_rubro_admitido_ck CHECK (
    rubro_id IS NULL OR categoria IN ('GASTO_MENOR', 'OTRO')
  );

-- «Obligatorio para lo nuevo, nulo para lo viejo»: NOT VALID rige para las filas que se insertan desde ahora y no revisa las ya guardadas. NO se hace VALIDATE.
ALTER TABLE movimiento_de_dinero
  ADD CONSTRAINT movimiento_de_dinero_rubro_obligatorio_ck CHECK (
    categoria IS NULL OR categoria NOT IN ('GASTO_MENOR', 'OTRO') OR rubro_id IS NOT NULL
  ) NOT VALID;

-- Un rubro desactivado no entra en una salida nueva. FOR SHARE: desactivar (UPDATE) y usarlo a la vez se serializan.
CREATE FUNCTION movimiento_de_dinero_rubro_activo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_activo boolean;
BEGIN
  IF NEW.rubro_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT r.activo INTO v_activo FROM public.rubro_de_gasto r WHERE r.id = NEW.rubro_id AND r.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN NEW;                                     -- no existe (o es de otra empresa): lo rechaza la clave foránea compuesta
  END IF;
  IF v_activo IS NOT TRUE THEN
    RAISE EXCEPTION 'una salida de dinero nueva no puede llevar un rubro de gasto desactivado'
      USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_dinero_rubro_inactivo';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER movimiento_de_dinero_rubro BEFORE INSERT ON movimiento_de_dinero
  FOR EACH ROW EXECUTE FUNCTION movimiento_de_dinero_rubro_activo();

REVOKE ALL ON FUNCTION movimiento_de_dinero_rubro_activo() FROM PUBLIC;

GRANT INSERT (rubro_id, sucursal_imputada_id) ON movimiento_de_dinero TO pedernal_app;
