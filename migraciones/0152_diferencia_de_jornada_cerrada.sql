-- 0152_diferencia_de_jornada_cerrada: PR-CAJ-8a, la «diferencia de jornada cerrada» (DEC-CAJ-115 y DEC-CAJ-116, dueño 05/12/2026).
-- QUÉ HACE (solo AGREGA; no cambia ninguna fila existente):
--   1. Crea `diferencia_de_jornada_cerrada` (solo inserción): la corrección de una jornada ya CERRADA, que no la reabre ni la modifica. Es un registro propio,
--      SEPARADO de `movimiento_caja`: no entra a ninguna sesión, no cambia el efectivo esperado ni el arqueo de nadie. Referencia la jornada y la sesión corregidas,
--      lleva importe con signo (ARS), medio (y cuenta), motivo obligatorio, quién y cuándo, y la fecha de la jornada EN LA QUE ENTRA (`fecha_de_registro`).
--   2. Disparador de alta: la jornada corregida existe, está CERRADA y es anterior a `fecha_de_registro`; la sesión corregida es de esa sucursal y de esa jornada; el
--      par medio-cuenta es válido (la misma regla que un movimiento de caja); y `fecha_de_registro` es la que corresponde: la fecha de negocio de HOY de la sucursal
--      si la jornada de hoy NO está CERRADA, y la siguiente si hoy ya está CERRADA (la diferencia entra en la PRÓXIMA jornada, no se pierde ni se rechaza). La base
--      recalcula la fecha con `fecha_de_negocio_de` (zona de la empresa y corte de la sucursal) y toma la jornada de hoy `FOR SHARE`: cerrar la jornada y registrar a
--      la vez se turnan, así que nunca queda dentro de una jornada ya cerrada.
--   3. `movimiento_caja_sin_corrige_jornada_ck` (`CHECK (corrige_jornada IS NULL) NOT VALID`): un movimiento NUEVO ya no puede llevar `corrige_jornada` (la vía vieja
--      mezclaba la fecha de hoy con la de otra jornada en la sesión de hoy). `NOT VALID` no revisa las filas existentes: los ajustes viejos se conservan y se siguen viendo.
-- NO toca `movimiento_caja_validar_alta` ni columnas existentes, no rellena nada y no migra datos. Lo que lee el cierre (el control nuevo y «Corrección posterior»)
--   es lectura sobre esta tabla: no hay columna de estado ni nada que se actualice después.
-- Reversión: `migraciones/reversiones/0152_revertir_diferencia_de_jornada_cerrada.sql` — FRENA si la tabla tiene filas («no se borra, se anula»); sin filas, borra todo lo de acá.
-- DEPENDE de 0001 (`solo_insercion`), 0026 (`jornada_de_sucursal`), 0027 (caja, `par_de_cobro_validar`) y 0028 (`fecha_de_negocio_de`); se comprueba al empezar. Probada por
--   `test/integracion/diferencia-de-jornada-cerrada-migracion.test.ts`. Solo corre contra el Postgres local de las pruebas; nunca contra Neon.
-- El importe, el motivo y la clave tienen la forma de `movimiento_caja` (0027): una prueba de paridad falla si difieren.

DO $$
BEGIN
  IF to_regclass('public.jornada_de_sucursal') IS NULL OR to_regclass('public.sesion_caja') IS NULL OR to_regclass('public.movimiento_caja') IS NULL
     OR to_regprocedure('public.fecha_de_negocio_de(uuid, uuid, timestamptz)') IS NULL OR to_regproc('public.par_de_cobro_validar') IS NULL
     OR to_regproc('public.solo_insercion') IS NULL THEN
    RAISE EXCEPTION '0152 necesita las migraciones 0001, 0026, 0027 y 0028 aplicadas' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE diferencia_de_jornada_cerrada (
  id                  uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id          uuid NOT NULL,
  sucursal_id         uuid NOT NULL,
  jornada_corregida   date NOT NULL,                -- la jornada CERRADA que se corrige (no cambia)
  sesion_corregida_id uuid NOT NULL,                -- la sesión de esa jornada a la que corresponde la diferencia
  medio_de_pago_id    uuid NOT NULL,
  cuenta_de_cobro_id  uuid,
  importe             numeric(18,2) NOT NULL,       -- con signo; no mueve el efectivo de ninguna sesión
  moneda              char(3) NOT NULL DEFAULT 'ARS',
  motivo              text NOT NULL,
  fecha_de_registro   date NOT NULL,                -- la fecha de la jornada EN LA QUE ENTRA: hoy, o la siguiente si hoy ya está cerrada
  registrado_por      uuid NOT NULL,
  registrado_en       timestamptz NOT NULL,         -- el `ahora` de la aplicación, no now()
  clave               text NOT NULL,
  huella              text NOT NULL,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diferencia_de_jornada_cerrada_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT diferencia_de_jornada_cerrada_clave_uk UNIQUE (empresa_id, clave),
  CONSTRAINT diferencia_de_jornada_cerrada_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT diferencia_de_jornada_cerrada_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT diferencia_de_jornada_cerrada_jornada_fkey FOREIGN KEY (empresa_id, sucursal_id, jornada_corregida)
    REFERENCES jornada_de_sucursal (empresa_id, sucursal_id, fecha_negocio),
  CONSTRAINT diferencia_de_jornada_cerrada_sesion_fkey FOREIGN KEY (sesion_corregida_id, empresa_id) REFERENCES sesion_caja (id, empresa_id),
  CONSTRAINT diferencia_de_jornada_cerrada_medio_fkey FOREIGN KEY (medio_de_pago_id, empresa_id) REFERENCES medio_de_pago (id, empresa_id),
  CONSTRAINT diferencia_de_jornada_cerrada_cuenta_fkey FOREIGN KEY (cuenta_de_cobro_id, empresa_id) REFERENCES cuenta_de_cobro (id, empresa_id),
  CONSTRAINT diferencia_de_jornada_cerrada_registrado_por_fkey FOREIGN KEY (registrado_por) REFERENCES persona (id),
  CONSTRAINT diferencia_de_jornada_cerrada_moneda_ck CHECK (moneda = 'ARS'),
  -- Misma forma que un AJUSTE de `movimiento_caja` (0027): con signo, distinto de cero y con el mismo tope.
  CONSTRAINT diferencia_de_jornada_cerrada_importe_ck CHECK (importe <> 0 AND abs(importe) <= 999999999.99),
  CONSTRAINT diferencia_de_jornada_cerrada_motivo_ck CHECK (
    motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
    AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
  ),
  CONSTRAINT diferencia_de_jornada_cerrada_anterior_ck CHECK (jornada_corregida < fecha_de_registro),
  CONSTRAINT diferencia_de_jornada_cerrada_clave_ck CHECK (clave ~ '^[A-Za-z0-9_-]{16,128}$'),
  CONSTRAINT diferencia_de_jornada_cerrada_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
-- Lo que lee el informe de la jornada original (por jornada corregida) y el cierre de la jornada de destino (por fecha de registro).
CREATE INDEX diferencia_de_jornada_cerrada_corregida_ix ON diferencia_de_jornada_cerrada (empresa_id, sucursal_id, jornada_corregida, registrado_en, id);
CREATE INDEX diferencia_de_jornada_cerrada_registro_ix ON diferencia_de_jornada_cerrada (empresa_id, sucursal_id, fecha_de_registro, registrado_en, id);

CREATE FUNCTION diferencia_de_jornada_cerrada_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_sesion_sucursal uuid;
  v_sesion_fecha date;
  v_estado text;
  v_hoy date;
  v_esperada date;
BEGIN
  -- La sesión corregida es de esa sucursal y de esa jornada.
  SELECT c.sucursal_id, s.fecha_negocio INTO v_sesion_sucursal, v_sesion_fecha
    FROM public.sesion_caja s JOIN public.caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
   WHERE s.id = NEW.sesion_corregida_id AND s.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_sesion_sucursal IS DISTINCT FROM NEW.sucursal_id OR v_sesion_fecha IS DISTINCT FROM NEW.jornada_corregida THEN
    RAISE EXCEPTION 'la sesión corregida no es de esa sucursal y esa jornada'
      USING ERRCODE = '23514', CONSTRAINT = 'diferencia_de_jornada_cerrada_sesion_invalida';
  END IF;

  -- La jornada corregida existe y está CERRADA (su anterioridad la fija `diferencia_de_jornada_cerrada_anterior_ck`).
  SELECT j.estado INTO v_estado
    FROM public.jornada_de_sucursal j
   WHERE j.empresa_id = NEW.empresa_id AND j.sucursal_id = NEW.sucursal_id AND j.fecha_negocio = NEW.jornada_corregida
     FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la jornada a corregir no existe'
      USING ERRCODE = '23514', CONSTRAINT = 'diferencia_de_jornada_cerrada_jornada_inexistente';
  END IF;
  IF v_estado <> 'CERRADA' THEN
    RAISE EXCEPTION 'la jornada a corregir no está cerrada'
      USING ERRCODE = '23514', CONSTRAINT = 'diferencia_de_jornada_cerrada_jornada_no_cerrada';
  END IF;

  -- Par medio-cuenta: la misma regla (activos, de la sucursal, tipo admitido) que un movimiento de caja.
  PERFORM public.par_de_cobro_validar('diferencia_de_jornada_cerrada', NEW.empresa_id, NEW.sucursal_id, NEW.medio_de_pago_id,
                                      NEW.cuenta_de_cobro_id, true);

  -- La jornada EN LA QUE ENTRA: hoy, o la siguiente si hoy ya está CERRADA. Se toma la de hoy `FOR SHARE`: cerrarla (UPDATE) y registrar a la vez se turnan.
  v_hoy := public.fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.registrado_en);
  IF v_hoy IS NULL THEN
    RAISE EXCEPTION 'la sucursal no existe'
      USING ERRCODE = '23514', CONSTRAINT = 'diferencia_de_jornada_cerrada_fecha_invalida';
  END IF;
  SELECT j.estado INTO v_estado
    FROM public.jornada_de_sucursal j
   WHERE j.empresa_id = NEW.empresa_id AND j.sucursal_id = NEW.sucursal_id AND j.fecha_negocio = v_hoy
     FOR SHARE;
  v_esperada := CASE WHEN FOUND AND v_estado = 'CERRADA' THEN v_hoy + 1 ELSE v_hoy END;
  IF NEW.fecha_de_registro IS DISTINCT FROM v_esperada THEN
    RAISE EXCEPTION 'la fecha de registro no es la de la jornada en la que entra'
      USING ERRCODE = '23514', CONSTRAINT = 'diferencia_de_jornada_cerrada_fecha_invalida';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER diferencia_de_jornada_cerrada_alta BEFORE INSERT ON diferencia_de_jornada_cerrada
  FOR EACH ROW EXECUTE FUNCTION diferencia_de_jornada_cerrada_validar_alta();
CREATE TRIGGER diferencia_de_jornada_cerrada_solo_insercion BEFORE UPDATE OR DELETE ON diferencia_de_jornada_cerrada
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER diferencia_de_jornada_cerrada_sin_truncate BEFORE TRUNCATE ON diferencia_de_jornada_cerrada
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios y seguridad por fila (el patrón de caja): la aplicación inserta y lee; nadie actualiza ni borra.
REVOKE ALL ON diferencia_de_jornada_cerrada FROM PUBLIC;
GRANT SELECT ON diferencia_de_jornada_cerrada TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, jornada_corregida, sesion_corregida_id, medio_de_pago_id, cuenta_de_cobro_id, importe, moneda, motivo,
              fecha_de_registro, registrado_por, registrado_en, clave, huella)
  ON diferencia_de_jornada_cerrada TO pedernal_app;
ALTER TABLE diferencia_de_jornada_cerrada ENABLE ROW LEVEL SECURITY;
ALTER TABLE diferencia_de_jornada_cerrada FORCE ROW LEVEL SECURITY;
CREATE POLICY diferencia_de_jornada_cerrada_app_leer ON diferencia_de_jornada_cerrada FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY diferencia_de_jornada_cerrada_app_alta ON diferencia_de_jornada_cerrada FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por = (SELECT app_persona_id()));

-- La vía vieja se cierra para filas NUEVAS; las existentes no se revisan (NOT VALID) y se conservan.
ALTER TABLE movimiento_caja ADD CONSTRAINT movimiento_caja_sin_corrige_jornada_ck CHECK (corrige_jornada IS NULL) NOT VALID;
