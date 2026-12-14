-- 0178_estadia_cliente_y_anonimizacion: una estadía puede quedar vinculada a un cliente (`parte`) y, si ese cliente se anonimiza, sus datos personales en la estadía se vacían.
-- Es ADITIVA: dos columnas nulas en `estadia` (`parte_id`, `anonimizada_en`), una clave foránea compuesta, un índice parcial, una restricción y dos caminos ACOTADOS dentro del disparador de cambio; ninguna fila existente cambia.
--
-- Reglas de esta migración (las mismas de 0001 a 0177):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0178_revertir_estadia_cliente_y_anonimizacion.sql`. FRENA (55000) si alguna estadía tiene `parte_id` o `anonimizada_en`.
--  * Ninguna función SECURITY DEFINER. La función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE. `parte_id` se fija UNA sola vez (NULL -> valor) y no se cambia ni se quita; `anonimizada_en` se fija UNA sola vez. Ambos son los ÚNICOS cambios admitidos sobre una estadía cerrada.
--
--  V1. El vínculo: `parte_id` apunta a la parte de la MISMA empresa (clave foránea compuesta). Se fija en cualquier estado de la estadía y cambia solo esa columna.
--  V2. La anonimización: solo una estadía vinculada (`parte_id` no nulo) se anonimiza, en cualquier estado, y cambia solo `anonimizada_en` y los datos personales (titular -> «Anonimizado»; teléfono, correo,
--      documento y nota -> nulos). Lo exige también una restricción de la fila (`estadia_anonimizada_ck`): una estadía con `anonimizada_en` no puede tener esos datos.
--  V4. Un cliente anonimizado no se vincula: al vincular, la base bloquea la fila de la parte (FOR SHARE) y rechaza si no existe o está ANONIMIZADA. Anonimizar una parte ya toma esa fila FOR UPDATE: si el vínculo va primero, la
--      anonimización lo ve y vacía la estadía; si la anonimización va primero, el vínculo espera y se rechaza. Así ninguna estadía queda atada a una parte anonimizada con sus datos personales vivos.
--  V3. El rastro de la estadía (estado, fechas, habitación, armado, cama, personas, quién y cuándo) NO cambia. La auditoría de la empresa no se toca desde acá.
ALTER TABLE estadia ADD COLUMN parte_id uuid;
ALTER TABLE estadia ADD COLUMN anonimizada_en timestamptz;
ALTER TABLE estadia
  ADD CONSTRAINT estadia_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id);
ALTER TABLE estadia
  ADD CONSTRAINT estadia_anonimizada_ck CHECK (
    anonimizada_en IS NULL
    OR (parte_id IS NOT NULL AND titular = 'Anonimizado' AND telefono IS NULL AND email IS NULL
        AND documento_tipo IS NULL AND documento_numero IS NULL AND nota IS NULL)
  );
CREATE INDEX estadia_parte_idx ON estadia (empresa_id, parte_id) WHERE parte_id IS NOT NULL;

GRANT UPDATE (parte_id, anonimizada_en) ON estadia TO pedernal_app;

-- Mismo cuerpo que el de 0175 más los dos caminos acotados al principio (después de la identidad, antes de «una estadía cerrada no cambia»).
CREATE OR REPLACE FUNCTION estadia_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.moneda IS DISTINCT FROM OLD.moneda OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una estadía no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_inmutable';
  END IF;
  -- V1: vincular la estadía con un cliente. Una sola vez, en cualquier estado, y no cambia nada más.
  IF NEW.parte_id IS DISTINCT FROM OLD.parte_id THEN
    IF OLD.parte_id IS NOT NULL OR NEW.parte_id IS NULL
       OR (to_jsonb(NEW) - 'parte_id') IS DISTINCT FROM (to_jsonb(OLD) - 'parte_id') THEN
      RAISE EXCEPTION 'el cliente de una estadía se fija una sola vez y no cambia nada más'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_cliente_fijo';
    END IF;
    RETURN NEW;
  END IF;
  -- V2: anonimizar los datos personales de una estadía vinculada. Una sola vez, en cualquier estado, y no cambia nada más.
  IF NEW.anonimizada_en IS DISTINCT FROM OLD.anonimizada_en THEN
    IF OLD.anonimizada_en IS NOT NULL OR NEW.anonimizada_en IS NULL OR OLD.parte_id IS NULL
       OR (to_jsonb(NEW) - 'anonimizada_en' - 'titular' - 'telefono' - 'email' - 'documento_tipo' - 'documento_numero' - 'nota')
          IS DISTINCT FROM
          (to_jsonb(OLD) - 'anonimizada_en' - 'titular' - 'telefono' - 'email' - 'documento_tipo' - 'documento_numero' - 'nota') THEN
      RAISE EXCEPTION 'la anonimización de una estadía vinculada se hace una sola vez y solo vacía los datos personales'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_anonimizacion_acotada';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.estado IN ('FINALIZADA', 'CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'una estadía cerrada no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cerrada';
  END IF;
  IF NEW.estado = OLD.estado THEN
    IF NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en
       OR NEW.salida_registrada_por IS DISTINCT FROM OLD.salida_registrada_por OR NEW.salida_registrada_en IS DISTINCT FROM OLD.salida_registrada_en
       OR NEW.cancelada_por IS DISTINCT FROM OLD.cancelada_por OR NEW.cancelada_en IS DISTINCT FROM OLD.cancelada_en
       OR NEW.motivo_de_cancelacion IS DISTINCT FROM OLD.motivo_de_cancelacion
       OR NEW.no_show_por IS DISTINCT FROM OLD.no_show_por OR NEW.no_show_en IS DISTINCT FROM OLD.no_show_en THEN
      RAISE EXCEPTION 'el rastro de un cambio de estado no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
    IF OLD.estado = 'EN_CASA' AND NEW.entrada IS DISTINCT FROM OLD.entrada THEN
      RAISE EXCEPTION 'la entrada ya registrada no se mueve'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_entrada_ya_registrada';
    END IF;
  ELSE
    IF NOT ((OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('EN_CASA', 'CANCELADA', 'NO_SHOW')) OR (OLD.estado = 'EN_CASA' AND NEW.estado = 'FINALIZADA')) THEN
      RAISE EXCEPTION 'transición de estado no permitida: % a %', OLD.estado, NEW.estado
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion';
    END IF;
    IF NEW.entrada IS DISTINCT FROM OLD.entrada OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.titular IS DISTINCT FROM OLD.titular
       OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.email IS DISTINCT FROM OLD.email OR NEW.documento_tipo IS DISTINCT FROM OLD.documento_tipo
       OR NEW.documento_numero IS DISTINCT FROM OLD.documento_numero OR NEW.adultos IS DISTINCT FROM OLD.adultos OR NEW.menores IS DISTINCT FROM OLD.menores
       OR NEW.importe_pactado IS DISTINCT FROM OLD.importe_pactado OR NEW.nota IS DISTINCT FROM OLD.nota
       OR NEW.armado_id IS DISTINCT FROM OLD.armado_id OR NEW.cama_id IS DISTINCT FROM OLD.cama_id
       OR (NEW.estado <> 'FINALIZADA' AND NEW.salida IS DISTINCT FROM OLD.salida)
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida > OLD.salida) THEN
      RAISE EXCEPTION 'un cambio de estado no cambia los datos de la estadía'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion_pura';
    END IF;
    IF (NEW.estado = 'EN_CASA' AND NEW.entrada_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'CANCELADA' AND NEW.cancelada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'NO_SHOW' AND NEW.no_show_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'el cambio de estado lo hace la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_persona_del_contexto';
    END IF;
    IF NEW.estado = 'FINALIZADA' AND (NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en) THEN
      RAISE EXCEPTION 'el rastro de la entrada no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- V4: un cliente anonimizado no se vincula (ver arriba). Solo mira al vincular (NULL -> valor); desvincular ya lo impide el camino V1.
CREATE FUNCTION estadia_verificar_cliente_vivo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
BEGIN
  SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = NEW.parte_id AND p.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado IS NULL OR v_estado = 'ANONIMIZADA' THEN
    RAISE EXCEPTION 'una estadía no se vincula con un cliente anonimizado'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cliente_anonimizado';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER estadia_cliente_vivo BEFORE UPDATE OF parte_id ON estadia FOR EACH ROW
  WHEN (NEW.parte_id IS NOT NULL AND NEW.parte_id IS DISTINCT FROM OLD.parte_id)
  EXECUTE FUNCTION estadia_verificar_cliente_vivo();
