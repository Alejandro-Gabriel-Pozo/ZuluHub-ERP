-- 0128: CAPACIDAD OPERATIVA DEL SALÓN (dueño, 02/12/2026: «Sí, corregir comensales; aprobado»). Aditiva y compatible hacia atrás: no cambia ni borra nada de lo cargado.
--
--  C1. `mesa.sillas`: las sillas (cubiertos) de la mesa, de 1 a 40. NULA = «sin cargar»: la mesa de prueba y toda mesa anterior queda así y NO suma capacidad hasta que
--      alguien la edite; no se inventa un valor por defecto. La capacidad de una sucursal es la suma de las sillas de sus mesas activas (se calcula al leer, no se guarda).
--  C2. `ocupacion_de_mesa`: cuántos comensales se sentaron en la cuenta de una mesa y con cuántas sillas. Una fila por cuenta. Los comensales son obligatorios (1 a 99) y se pueden
--      corregir mientras la cuenta está abierta (por versión; el caso de uso audita antes y después). `sillas` es la FOTO de las sillas con que se abrió, o la suma que corrigió quien
--      unió mesas; nula si la mesa no tenía sillas cargadas. `excede` (más comensales que sillas) es derivada: AVISA y REGISTRA, no bloquea. No se borra nunca.
--      Las cuentas anteriores a esta migración no tienen fila: se leen como «sin dato» y no entran en la ocupación.
--  C3. `union_de_mesas` (de solo inserción): cuatro columnas nulas con lo que se SUMÓ al unir (sillas y comensales) y lo que quedó después de la corrección de quien unió (0 = sin dato). Las uniones
--      anteriores quedan con nulos; o las cuatro están, o ninguna.
--
-- Revertir: `migraciones/reversiones/0128_revertir_capacidad_del_salon.sql` (frena si hay datos).

-- ---------------------------------------------------------------------------------------------
-- C1. Las sillas de la mesa
-- ---------------------------------------------------------------------------------------------
ALTER TABLE mesa ADD COLUMN sillas smallint CONSTRAINT mesa_sillas_ck CHECK (sillas BETWEEN 1 AND 40);
GRANT INSERT (sillas) ON mesa TO pedernal_app;
GRANT UPDATE (sillas) ON mesa TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- C2. La ocupación de la cuenta de una mesa
-- ---------------------------------------------------------------------------------------------
CREATE TABLE ocupacion_de_mesa (
  empresa_id       uuid NOT NULL REFERENCES empresa (id),
  cuenta_id        uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  mesa_id          uuid NOT NULL,                                       -- la mesa donde está la cuenta (cambiar de mesa la mueve)
  comensales       smallint NOT NULL CONSTRAINT ocupacion_comensales_ck CHECK (comensales BETWEEN 1 AND 99),
  sillas           smallint CONSTRAINT ocupacion_sillas_ck CHECK (sillas BETWEEN 1 AND 99),   -- nula: la mesa no tenía sillas cargadas
  excede           boolean GENERATED ALWAYS AS (sillas IS NOT NULL AND comensales > sillas) STORED,
  registrada_por   uuid NOT NULL REFERENCES persona (id),
  registrada_en    timestamptz NOT NULL,                                -- el `ahora` de la aplicación, no now()
  actualizada_por  uuid NOT NULL REFERENCES persona (id),
  actualizada_en   timestamptz NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  version          integer NOT NULL DEFAULT 1,
  CONSTRAINT ocupacion_pkey PRIMARY KEY (empresa_id, cuenta_id),
  CONSTRAINT ocupacion_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT ocupacion_mesa_fkey FOREIGN KEY (mesa_id, empresa_id) REFERENCES mesa (id, empresa_id),
  CONSTRAINT ocupacion_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT ocupacion_actualizacion_ck CHECK (actualizada_en >= registrada_en)
);
CREATE INDEX ocupacion_sucursal_ix ON ocupacion_de_mesa (empresa_id, sucursal_id);

-- La cuenta y la mesa son de la sucursal de la fila (la FK compuesta solo cuida la empresa); la identidad no cambia nunca.
CREATE FUNCTION ocupacion_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cuenta_sucursal uuid;
  v_mesa_sucursal uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.cuenta_id IS DISTINCT FROM OLD.cuenta_id
     OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id OR NEW.registrada_por IS DISTINCT FROM OLD.registrada_por
     OR NEW.registrada_en IS DISTINCT FROM OLD.registrada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en) THEN
    RAISE EXCEPTION 'la identidad de la ocupación de una mesa no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_inmutable';
  END IF;
  SELECT c.sucursal_id INTO v_cuenta_sucursal FROM public.cuenta_consumo c WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id;
  SELECT m.sucursal_id INTO v_mesa_sucursal FROM public.mesa m WHERE m.id = NEW.mesa_id AND m.empresa_id = NEW.empresa_id;
  IF v_cuenta_sucursal IS DISTINCT FROM NEW.sucursal_id OR v_mesa_sucursal IS DISTINCT FROM NEW.sucursal_id THEN
    RAISE EXCEPTION 'la cuenta y la mesa son de la sucursal de la ocupación'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_sucursal_invalida';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER ocupacion_validar_alta_o_cambio BEFORE INSERT OR UPDATE ON ocupacion_de_mesa FOR EACH ROW EXECUTE FUNCTION ocupacion_validar();
CREATE TRIGGER ocupacion_version BEFORE UPDATE ON ocupacion_de_mesa FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER ocupacion_sin_borrado BEFORE DELETE ON ocupacion_de_mesa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER ocupacion_sin_truncate BEFORE TRUNCATE ON ocupacion_de_mesa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON ocupacion_de_mesa FROM PUBLIC;
GRANT SELECT ON ocupacion_de_mesa TO pedernal_app;
GRANT INSERT (empresa_id, cuenta_id, sucursal_id, mesa_id, comensales, sillas, registrada_por, registrada_en, actualizada_por, actualizada_en)
  ON ocupacion_de_mesa TO pedernal_app;
GRANT UPDATE (mesa_id, comensales, sillas, actualizada_por, actualizada_en) ON ocupacion_de_mesa TO pedernal_app;

ALTER TABLE ocupacion_de_mesa ENABLE ROW LEVEL SECURITY;
ALTER TABLE ocupacion_de_mesa FORCE ROW LEVEL SECURITY;
CREATE POLICY ocupacion_de_mesa_app_leer ON ocupacion_de_mesa FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ocupacion_de_mesa_app_alta ON ocupacion_de_mesa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrada_por = (SELECT app_persona_id())
    AND actualizada_por = (SELECT app_persona_id()));
CREATE POLICY ocupacion_de_mesa_app_cambiar ON ocupacion_de_mesa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND actualizada_por = (SELECT app_persona_id()));

-- ---------------------------------------------------------------------------------------------
-- C3. Lo que se sumó y lo que quedó al unir mesas
-- ---------------------------------------------------------------------------------------------
ALTER TABLE union_de_mesas
  ADD COLUMN sillas_sumadas smallint,
  ADD COLUMN comensales_sumados smallint,
  ADD COLUMN sillas_resultantes smallint,
  ADD COLUMN comensales_resultantes smallint;
ALTER TABLE union_de_mesas
  ADD CONSTRAINT union_capacidad_ck CHECK (
    (sillas_sumadas IS NULL AND comensales_sumados IS NULL AND sillas_resultantes IS NULL AND comensales_resultantes IS NULL)
    OR (sillas_sumadas BETWEEN 0 AND 99 AND comensales_sumados BETWEEN 0 AND 99
        AND sillas_resultantes BETWEEN 0 AND 99 AND comensales_resultantes BETWEEN 0 AND 99));
GRANT INSERT (sillas_sumadas, comensales_sumados, sillas_resultantes, comensales_resultantes) ON union_de_mesas TO pedernal_app;
