-- 0145_conciliacion_de_tanda: PR-PRO-1 «Conciliar al reponer» (DEC-PRO-100, 101 y 104 a 106, dueño, 05/12/2026): al abrir una orden de producción de un producto que ya tiene saldo teórico, la persona dice cuánto quedó
-- (una cantidad, el 0 incluido, o «No sé») y el sistema guarda la pregunta con su respuesta. UNA tabla nueva, de solo inserción, una fila por orden.
-- QUÉ HACE: crea `conciliacion_de_tanda` y sus disparadores. No toca ninguna tabla ni fila existente, no siembra nada y no agrega ningún motivo de movimiento (el ajuste que la conciliación genera es un `AJUSTE` / `CORRECCION` con
-- origen `CONCILIACION_DE_TANDA`: el origen lo admite la base como está y la lista de orígenes vive en el código). Solo AGREGA.
-- Cada fila guarda, sin nada calculado que no se pueda reconstruir ni texto libre que PRO-2 deba agrupar: la orden, el producto, el artículo, la versión de receta sellada de la orden, el depósito, la unidad, la FOTO del saldo teórico leído
-- bajo la cerradura del saldo, la respuesta (`CONTADO` con cantidad exacta, o `NO_SE`), la diferencia (teórico − contado; positivo = falta mercadería; VACÍA en `NO_SE`, nunca 0), el estado (`CONCILIADA` | `PENDIENTE`), el movimiento de
-- stock que generó (si lo hubo), quién y cuándo.
-- Se frena con un error claro si la tabla ya existe. DEPENDE de 0001, 0025, 0030 y 0033.
-- Reversión: `migraciones/reversiones/0145_revertir_conciliacion_de_tanda.sql` (se frena si hay filas: se perderían respuestas de conteo; hay que avisar al dueño). Probada por `test/integracion/conciliacion-de-tanda-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.orden_de_produccion') IS NULL OR to_regclass('public.movimiento_de_stock') IS NULL
     OR to_regclass('public.articulo_de_stock') IS NULL OR to_regclass('public.unidad_de_medida') IS NULL THEN
    RAISE EXCEPTION 'la conciliación de tanda requiere 0033_produccion (y 0030_stock) aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION 'la conciliación de tanda requiere 0001 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.conciliacion_de_tanda') IS NOT NULL THEN
    RAISE EXCEPTION 'la conciliación de tanda nace en 0145: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE conciliacion_de_tanda (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id       uuid NOT NULL REFERENCES empresa (id),
  orden_id         uuid NOT NULL,
  producto_id      uuid NOT NULL,
  articulo_id      uuid NOT NULL,
  composicion_id   uuid NOT NULL,          -- la versión de receta sellada de la orden
  deposito_id      uuid NOT NULL,          -- el depósito de destino de la orden (donde se cuenta lo que quedó)
  unidad_id        text NOT NULL,          -- la unidad de stock del producto: en ella van el teórico, lo contado y la diferencia
  saldo_teorico    numeric(18,4) NOT NULL CONSTRAINT conciliacion_de_tanda_teorico_ck CHECK (saldo_teorico > 0 AND saldo_teorico < 100000000000000),
  respuesta        text NOT NULL CONSTRAINT conciliacion_de_tanda_respuesta_ck CHECK (respuesta IN ('CONTADO', 'NO_SE')),
  cantidad_contada numeric(18,4) CONSTRAINT conciliacion_de_tanda_contada_ck CHECK (cantidad_contada >= 0 AND cantidad_contada < 100000000000000),
  diferencia       numeric(18,4) CONSTRAINT conciliacion_de_tanda_diferencia_ck CHECK (diferencia > -100000000000000 AND diferencia < 100000000000000),
  estado           text NOT NULL CONSTRAINT conciliacion_de_tanda_estado_ck CHECK (estado IN ('CONCILIADA', 'PENDIENTE')),
  movimiento_id    uuid,
  registrada_por   uuid NOT NULL REFERENCES persona (id),
  registrada_en    timestamptz NOT NULL CONSTRAINT conciliacion_de_tanda_en_ck CHECK (registrada_en >= timestamptz '2000-01-01 00:00:00+00' AND registrada_en < timestamptz '2200-01-01 00:00:00+00'),
  CONSTRAINT conciliacion_de_tanda_id_empresa_uk UNIQUE (id, empresa_id),
  -- UNA conciliación por orden: el doble clic y dos pestañas con la misma orden dejan una sola.
  CONSTRAINT conciliacion_de_tanda_orden_uk UNIQUE (empresa_id, orden_id),
  CONSTRAINT conciliacion_de_tanda_movimiento_uk UNIQUE (empresa_id, movimiento_id),
  -- «No sé» no inventa un número: sin cantidad, sin diferencia (vacía, no 0), pendiente y sin movimiento. Lo contado trae su diferencia exacta (teórico − contado).
  CONSTRAINT conciliacion_de_tanda_coherente_ck CHECK (
    (respuesta = 'NO_SE' AND cantidad_contada IS NULL AND diferencia IS NULL AND estado = 'PENDIENTE' AND movimiento_id IS NULL)
    OR (respuesta = 'CONTADO' AND cantidad_contada IS NOT NULL AND diferencia IS NOT NULL AND diferencia = saldo_teorico - cantidad_contada)
  ),
  -- Lo contado: sin diferencia no hay movimiento; con diferencia lo hay, salvo un excedente que no tuvo lote donde entrar (queda PENDIENTE, registrado como inconsistencia).
  CONSTRAINT conciliacion_de_tanda_movimiento_ck CHECK (
    respuesta = 'NO_SE'
    OR (estado = 'CONCILIADA' AND (diferencia = 0) = (movimiento_id IS NULL))
    OR (estado = 'PENDIENTE' AND diferencia < 0 AND movimiento_id IS NULL)
  ),
  CONSTRAINT conciliacion_de_tanda_orden_fkey FOREIGN KEY (orden_id, empresa_id) REFERENCES orden_de_produccion (id, empresa_id),
  CONSTRAINT conciliacion_de_tanda_articulo_fkey FOREIGN KEY (articulo_id, empresa_id) REFERENCES articulo_de_stock (id, empresa_id),
  CONSTRAINT conciliacion_de_tanda_composicion_fkey FOREIGN KEY (composicion_id, empresa_id) REFERENCES composicion (id, empresa_id),
  CONSTRAINT conciliacion_de_tanda_deposito_fkey FOREIGN KEY (deposito_id, empresa_id) REFERENCES deposito (id, empresa_id),
  CONSTRAINT conciliacion_de_tanda_unidad_fkey FOREIGN KEY (unidad_id) REFERENCES unidad_de_medida (id),
  CONSTRAINT conciliacion_de_tanda_movimiento_fkey FOREIGN KEY (movimiento_id, empresa_id) REFERENCES movimiento_de_stock (id, empresa_id)
);
CREATE INDEX conciliacion_de_tanda_producto_ix ON conciliacion_de_tanda (empresa_id, producto_id, registrada_en DESC);

-- La fila dice lo mismo que la orden y que el libro: producto, artículo, receta sellada y depósito de la orden; la unidad de stock del artículo; y el movimiento (si hay) es el AJUSTE de esta orden, del mismo depósito.
CREATE FUNCTION conciliacion_de_tanda_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  o record;
  v_unidad text;
  m record;
BEGIN
  SELECT x.producto_id, x.articulo_id, x.composicion_id, x.deposito_destino_id INTO o
    FROM public.orden_de_produccion x WHERE x.id = NEW.orden_id AND x.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la orden de la conciliación no existe' USING ERRCODE = '23503', CONSTRAINT = 'conciliacion_de_tanda_orden_fkey';
  END IF;
  IF o.producto_id <> NEW.producto_id OR o.articulo_id <> NEW.articulo_id OR o.composicion_id <> NEW.composicion_id OR o.deposito_destino_id <> NEW.deposito_id THEN
    RAISE EXCEPTION 'la conciliación dice otra cosa que su orden (producto, artículo, receta o depósito)' USING ERRCODE = '23514', CONSTRAINT = 'conciliacion_de_tanda_es_la_de_la_orden';
  END IF;
  SELECT a.unidad_de_stock_id INTO v_unidad FROM public.articulo_de_stock a WHERE a.id = NEW.articulo_id AND a.empresa_id = NEW.empresa_id;
  IF v_unidad IS DISTINCT FROM NEW.unidad_id THEN
    RAISE EXCEPTION 'la unidad de la conciliación es la de stock del artículo' USING ERRCODE = '23514', CONSTRAINT = 'conciliacion_de_tanda_es_la_de_la_orden';
  END IF;
  IF NEW.movimiento_id IS NOT NULL THEN
    SELECT x.clase, x.origen_tipo, x.origen_id, x.deposito_id INTO m
      FROM public.movimiento_de_stock x WHERE x.id = NEW.movimiento_id AND x.empresa_id = NEW.empresa_id;
    IF NOT FOUND OR m.clase <> 'AJUSTE' OR m.origen_tipo <> 'CONCILIACION_DE_TANDA' OR m.origen_id IS DISTINCT FROM NEW.orden_id OR m.deposito_id <> NEW.deposito_id THEN
      RAISE EXCEPTION 'el movimiento de la conciliación es el ajuste de esta orden en su depósito' USING ERRCODE = '23514', CONSTRAINT = 'conciliacion_de_tanda_movimiento_es_el_de_la_orden';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER conciliacion_de_tanda_alta BEFORE INSERT ON conciliacion_de_tanda
  FOR EACH ROW EXECUTE FUNCTION conciliacion_de_tanda_validar();
-- De solo inserción (una corrección es un registro nuevo con motivo, fuera de este tramo): nadie cambia ni borra una conciliación, ni el dueño de la base.
CREATE TRIGGER conciliacion_de_tanda_solo_insercion BEFORE UPDATE OR DELETE ON conciliacion_de_tanda
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER conciliacion_de_tanda_sin_truncate BEFORE TRUNCATE ON conciliacion_de_tanda
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: solo leer e insertar, por columna. Nadie recibe UPDATE, DELETE ni TRUNCATE.
REVOKE ALL ON conciliacion_de_tanda FROM PUBLIC;
GRANT SELECT ON conciliacion_de_tanda TO pedernal_app;
GRANT INSERT (id, empresa_id, orden_id, producto_id, articulo_id, composicion_id, deposito_id, unidad_id, saldo_teorico, respuesta, cantidad_contada,
              diferencia, estado, movimiento_id, registrada_por, registrada_en)
  ON conciliacion_de_tanda TO pedernal_app;

-- RLS activa y forzada: una política por comando, siempre con la empresa del contexto; quien responde es la persona del contexto.
ALTER TABLE conciliacion_de_tanda ENABLE ROW LEVEL SECURITY;
ALTER TABLE conciliacion_de_tanda FORCE ROW LEVEL SECURITY;
CREATE POLICY conciliacion_de_tanda_app_leer ON conciliacion_de_tanda FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY conciliacion_de_tanda_app_alta ON conciliacion_de_tanda FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND registrada_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
