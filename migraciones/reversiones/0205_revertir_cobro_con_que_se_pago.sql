-- 0205_revertir_cobro_con_que_se_pago: deja la base como estaba con 0200. FRENA (55000) si algún cobro tiene `con_que_se_pago`: es lo que se registró de cómo se pagó y no se descarta sin decisión del dueño
-- (avisarle antes de correrla). Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones
-- no la aplica. Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0205_revertir_cobro_con_que_se_pago.sql
--     COMMIT;
--
-- No usa CASCADE. Restaura el cuerpo de `cobro_validar_alta` de 0090 (copiado tal cual) y borra solo la fila de 0205 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cobro' AND column_name = 'con_que_se_pago') THEN
    RAISE EXCEPTION '0205 no está aplicada (cobro.con_que_se_pago no existe)' USING ERRCODE = '55000';
  END IF;
  EXECUTE 'SELECT count(*) FROM public.cobro WHERE con_que_se_pago IS NOT NULL' INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay cobros con «con qué se pagó» (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.cobro_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_mov record;
  v_medio record;
BEGIN
  SELECT m.clase, m.medio_de_pago_id INTO v_mov
    FROM public.movimiento_caja m WHERE m.id = NEW.movimiento_id AND m.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_mov.clase <> 'COBRO' THEN
    RAISE EXCEPTION 'la fila de cobro es de un movimiento de clase COBRO'
      USING ERRCODE = '23514', CONSTRAINT = 'cobro_clase_invalida';
  END IF;
  SELECT d.pide_cupon, d.pide_ultimos4, d.pide_marca, d.pide_cuotas, d.pide_dni,
         d.avisa_si_falta_cupon, d.avisa_si_falta_ultimos4, d.avisa_si_falta_marca, d.avisa_si_falta_cuotas, d.avisa_si_falta_dni INTO v_medio
    FROM public.medio_de_pago d WHERE d.id = v_mov.medio_de_pago_id AND d.empresa_id = NEW.empresa_id;
  -- Cada dato presente tiene que estar habilitado en el medio del movimiento (la pantalla no lo ofrece y el servidor no lo confía).
  IF (NEW.cupon IS NOT NULL AND NOT v_medio.pide_cupon)
     OR (NEW.ultimos4 IS NOT NULL AND NOT v_medio.pide_ultimos4)
     OR (NEW.marca_de_tarjeta_id IS NOT NULL AND NOT v_medio.pide_marca)
     OR (NEW.cuotas IS NOT NULL AND NOT v_medio.pide_cuotas)
     OR (NEW.dni IS NOT NULL AND NOT v_medio.pide_dni) THEN
    RAISE EXCEPTION 'el medio de pago no habilitó ese dato'
      USING ERRCODE = '23514', CONSTRAINT = 'cobro_dato_no_habilitado';
  END IF;
  -- La marca es de la lista de marcas y está activa al cobrar (los cobros viejos conservan la que se desactivó después).
  IF NEW.marca_de_tarjeta_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.valor_de_lista v
     WHERE v.id = NEW.marca_de_tarjeta_id AND v.lista = 'MARCAS_DE_TARJETA' AND v.activo
  ) THEN
    RAISE EXCEPTION 'la marca no es una marca de tarjeta activa'
      USING ERRCODE = '23514', CONSTRAINT = 'cobro_marca_invalida';
  END IF;
  -- El sello (PR-7-caja): qué datos que el medio pide quedaron vacíos AHORA, en el orden fijo de los datos. Lo calcula la base con la configuración
  -- vigente al insertar; el código no lo escribe (sin INSERT sobre la columna) ni lo puede olvidar. No rechaza nada. Un cobro nunca cambia después (solo inserción).
  NEW.datos_pendientes := array_remove(ARRAY[
    CASE WHEN v_medio.avisa_si_falta_cupon AND NEW.cupon IS NULL THEN 'cupon' END,
    CASE WHEN v_medio.avisa_si_falta_ultimos4 AND NEW.ultimos4 IS NULL THEN 'ultimos4' END,
    CASE WHEN v_medio.avisa_si_falta_marca AND NEW.marca_de_tarjeta_id IS NULL THEN 'marca' END,
    CASE WHEN v_medio.avisa_si_falta_cuotas AND NEW.cuotas IS NULL THEN 'cuotas' END,
    CASE WHEN v_medio.avisa_si_falta_dni AND NEW.dni IS NULL THEN 'dni' END
  ]::text[], NULL);
  RETURN NEW;
END
$$;

REVOKE INSERT (con_que_se_pago) ON public.cobro FROM pedernal_app;
ALTER TABLE public.cobro DROP CONSTRAINT cobro_con_que_se_pago_ck;
ALTER TABLE public.cobro DROP COLUMN con_que_se_pago;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0205_cobro_con_que_se_pago.sql';
  END IF;
END
$$;
