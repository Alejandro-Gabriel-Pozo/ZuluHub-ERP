-- 0205_cobro_con_que_se_pago: QR con «con qué se pagó» (dueño, 17/12/2026: «QR debe poder seleccionar entre tarjeta de crédito, tarjeta de débito o transferencia. Pero no pedir esos datos, porque los QR no los dejan»; DEC-CAJ-124).
-- Es ADITIVA y compatible hacia atrás:
--  * `cobro.con_que_se_pago`: columna NULL (no reescribe filas; los cobros ya hechos quedan sin dato) con un CHECK de lista cerrada (`TARJETA_CREDITO`, `TARJETA_DEBITO`, `TRANSFERENCIA`) y `GRANT INSERT` al rol de la
--    aplicación (UPDATE no: un cobro no cambia nunca, los disparadores de solo inserción lo frenan).
--  * `cobro_validar_alta` (disparador BEFORE INSERT, cuerpo vigente de 0090): mismo cuerpo, más una cláusula: con `con_que_se_pago` presente, el medio del movimiento tiene que ser de tipo QR (`cobro_con_que_se_pago_solo_qr`).
-- NO es un «dato del cobro» (cupón, últimos 4, marca, cuotas, DNI): no se pide, no deja pendientes y `medio_de_pago_datos_ck` no cambia: el QR sigue sin admitir ningún dato.
-- Sin relleno de datos. Reversión: `migraciones/reversiones/0205_revertir_cobro_con_que_se_pago.sql` (FRENA si hay cobros con valor y restaura el cuerpo de 0090).
-- DEPENDE de 0027 (`cobro`) y 0090 (cuerpo vigente de `cobro_validar_alta`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.cobro') IS NULL OR to_regprocedure('public.cobro_validar_alta()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cobro' AND column_name = 'datos_pendientes') THEN
    RAISE EXCEPTION '0205 necesita 0027 y 0090 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cobro' AND column_name = 'con_que_se_pago') THEN
    RAISE EXCEPTION '«con qué se pagó» nace en 0205: la columna ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE cobro
  ADD COLUMN con_que_se_pago text,
  ADD CONSTRAINT cobro_con_que_se_pago_ck CHECK (con_que_se_pago IS NULL OR con_que_se_pago IN ('TARJETA_CREDITO', 'TARJETA_DEBITO', 'TRANSFERENCIA'));
GRANT INSERT (con_que_se_pago) ON cobro TO pedernal_app;

CREATE OR REPLACE FUNCTION cobro_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_mov record;
  v_medio record;
  v_tipo text;
BEGIN
  SELECT m.clase, m.medio_de_pago_id INTO v_mov
    FROM public.movimiento_caja m WHERE m.id = NEW.movimiento_id AND m.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_mov.clase <> 'COBRO' THEN
    RAISE EXCEPTION 'la fila de cobro es de un movimiento de clase COBRO'
      USING ERRCODE = '23514', CONSTRAINT = 'cobro_clase_invalida';
  END IF;
  SELECT d.tipo INTO v_tipo FROM public.medio_de_pago d WHERE d.id = v_mov.medio_de_pago_id AND d.empresa_id = NEW.empresa_id;
  -- DEC-CAJ-124: «con qué se pagó» es solo de un cobro por QR (el medio del movimiento; la pantalla lo ofrece solo ahí y el servidor no lo confía).
  IF NEW.con_que_se_pago IS NOT NULL AND v_tipo IS DISTINCT FROM 'QR' THEN
    RAISE EXCEPTION 'solo un cobro por QR registra con qué se pagó'
      USING ERRCODE = '23514', CONSTRAINT = 'cobro_con_que_se_pago_solo_qr';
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
