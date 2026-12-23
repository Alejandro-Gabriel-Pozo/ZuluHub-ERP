-- 0213_renglones_pactados: el precio PACTADO de cada noche de una estadía (tramo T3 de la cadena del dinero de Reservas; plan v3 `00-cadena-del-dinero-v3.md` y PR-RES-hotel §3.6 del repositorio
-- de documentos). El precio queda congelado en renglones (la «foto»): cambiarlo después es anular el renglón y cargar otro. No mueve plata.
-- Es ADITIVA: dos tablas nuevas (`pacto_de_precio` y `renglon_pactado`) y disparadores nuevos; ninguna columna en tablas existentes y ninguna función existente se reemplaza. `estadia.importe_pactado`
-- queda como está: una estadía con renglones vigentes NO lo lleva (una sola fuente del total). No hay relleno: el renglón exige un producto del catálogo, que el importe viejo no tiene, y en
-- producción no hay estadías cargadas (conteo en solo lectura del 21/12/2026).
--
-- Reglas de esta migración (las mismas de 0001 a 0212):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0213_revertir_renglones_pactados.sql`. FRENA (55000) si alguna de las dos tablas tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. INSERT y UPDATE por columna. RLS activa y FORZADA; una política por comando. Solo la aplicación.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA.
--  * La persona que actúa es la del contexto firmado (`app_persona_id()`). La auditoría la escribe el caso de uso en la misma transacción.
--  * El dinero es `numeric(18,2)` en pesos (`ARS`), nunca un decimal flotante; `id` con `uuidv7()`.
--  * DEPENDE de 0001, 0025 (`producto`), 0173 (`estadia`) y 0191 (tarifas); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-renglones-migracion.test.ts`):
--  R1. `pacto_de_precio` es UNA operación sobre el precio (su `id` es la clave de idempotencia y `huella` dice qué se pidió); solo inserción.
--  R2. Un renglón es de UNA noche y UN producto (con su ocupación). Entre los VIGENTES no hay dos iguales. Solo cambia: VIGENTE -> ANULADO (una vez) o `liquidacion_id` NULL -> valor (una vez;
--      sin permiso de columna hasta la migración de la cuenta de la estadía).
--  R3. Ninguna noche gratis sin motivo (salvo que la tarifa diga cero); el motivo de cortesía va SOLO en las noches en cero (es lo que cuenta el reporte de cortesías).
--  R5. Noche NO DORMIDA (salida anticipada, o acortar con el huésped adentro): el renglón sigue vigente y conserva su importe (se cobra), con la marca `no_dormida_por_pacto_id` (quién, cuándo
--      y motivo están en ese pacto). No es ocupación: la agenda de esas noches se libera. La marca se pone una vez; si la estadía se vuelve a alargar, el renglón se anula y se copia sin marca.
--  R4. DIFERIDO AL COMMIT (`estadia_precio_coherente` / `renglon_precio_coherente`): una estadía cancelada o sin presentarse no tiene renglones vigentes; toda noche vigente está dentro de
--      `[entrada, salida)`, salvo las marcadas como no dormidas, que son de `salida` en adelante y solo de una estadía en casa o finalizada; y con
--      renglones vigentes `importe_pactado` es nulo.

DO $$
BEGIN
  IF to_regclass('public.estadia') IS NULL OR to_regclass('public.producto') IS NULL OR to_regclass('public.tarifa') IS NULL OR to_regclass('public.valor_de_tarifa') IS NULL
     OR to_regclass('public.persona') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION 'los renglones pactados requieren 0001, 0025, 0173 y 0191 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.pacto_de_precio') IS NOT NULL OR to_regclass('public.renglon_pactado') IS NOT NULL THEN
    RAISE EXCEPTION 'los renglones pactados nacen en esta migración: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE pacto_de_precio (
  id          uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia de la operación
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  tipo        text NOT NULL,
  huella      text NOT NULL,
  motivo      text,
  hecho_por   uuid NOT NULL,
  hecho_en    timestamptz NOT NULL,             -- el `ahora` de la aplicación, no now()
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pacto_de_precio_pkey PRIMARY KEY (id),
  CONSTRAINT pacto_id_empresa_estadia_uk UNIQUE (id, empresa_id, estadia_id),
  CONSTRAINT pacto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT pacto_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT pacto_hecho_por_fkey FOREIGN KEY (hecho_por) REFERENCES persona (id),
  CONSTRAINT pacto_tipo_ck CHECK (tipo IN ('PACTAR', 'AJUSTAR', 'QUITAR', 'NOCHES_NO_DORMIDAS', 'POR_CAMBIO_DE_ESTADIA')),
  CONSTRAINT pacto_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  CONSTRAINT pacto_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 200)),
  CONSTRAINT pacto_motivo_obligatorio_ck CHECK (tipo NOT IN ('AJUSTAR', 'QUITAR', 'NOCHES_NO_DORMIDAS') OR motivo IS NOT NULL)
);
CREATE INDEX pacto_por_estadia_idx ON pacto_de_precio (empresa_id, estadia_id);

CREATE TABLE renglon_pactado (
  id                   uuid NOT NULL DEFAULT uuidv7(),
  empresa_id           uuid NOT NULL,
  sucursal_id          uuid NOT NULL,
  estadia_id           uuid NOT NULL,
  pacto_id             uuid NOT NULL,
  noche                date NOT NULL,
  producto_id          uuid NOT NULL,               -- el concepto, un producto vendible del catálogo (D-41): da la alícuota y el nombre al facturar
  clave_de_ocupacion   text,                        -- la de la tarifa (ADULTOS o MENOR); nula en un precio a mano
  cantidad             smallint NOT NULL,
  importe              numeric(18,2) NOT NULL,      -- el total del renglón, IVA incluido
  moneda               char(3) NOT NULL DEFAULT 'ARS',
  origen               text NOT NULL,
  tarifa_id            uuid,
  valor_id             uuid,
  origen_del_precio    text,                        -- la foto de la regla: base, día de la semana o feriado
  motivo_de_cortesia   text,
  estado               text NOT NULL DEFAULT 'VIGENTE',
  anulado_por_pacto_id uuid,
  motivo_de_anulacion  text,
  no_dormida_por_pacto_id uuid,                     -- R5: con dato, la noche se cobra aunque no se durmió
  liquidacion_id       uuid,                        -- la marca de «pasada a la cuenta»; sin permiso de columna hasta la migración de la cuenta de la estadía
  creado_en            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT renglon_pactado_pkey PRIMARY KEY (id),
  CONSTRAINT renglon_id_empresa_estadia_uk UNIQUE (id, empresa_id, estadia_id),
  CONSTRAINT renglon_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT renglon_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT renglon_pacto_fkey FOREIGN KEY (pacto_id, empresa_id, estadia_id) REFERENCES pacto_de_precio (id, empresa_id, estadia_id),
  CONSTRAINT renglon_anulado_por_fkey FOREIGN KEY (anulado_por_pacto_id, empresa_id, estadia_id) REFERENCES pacto_de_precio (id, empresa_id, estadia_id),
  CONSTRAINT renglon_no_dormida_fkey FOREIGN KEY (no_dormida_por_pacto_id, empresa_id, estadia_id) REFERENCES pacto_de_precio (id, empresa_id, estadia_id),
  CONSTRAINT renglon_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT renglon_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT renglon_valor_fkey FOREIGN KEY (valor_id, empresa_id) REFERENCES valor_de_tarifa (id, empresa_id),
  CONSTRAINT renglon_clave_ck CHECK (clave_de_ocupacion IS NULL OR clave_de_ocupacion IN ('ADULTOS', 'MENOR')),
  CONSTRAINT renglon_cantidad_ck CHECK (cantidad BETWEEN 1 AND 99),
  CONSTRAINT renglon_importe_ck CHECK (importe >= 0 AND importe < 1000000000),
  CONSTRAINT renglon_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT renglon_origen_ck CHECK (COALESCE(
    (origen = 'TARIFA' AND tarifa_id IS NOT NULL AND valor_id IS NOT NULL AND origen_del_precio IN ('BASE', 'DIA_DE_SEMANA', 'FERIADO'))
    OR (origen IN ('MANUAL', 'PACTADO') AND tarifa_id IS NULL AND valor_id IS NULL AND origen_del_precio IS NULL), false
  )),
  CONSTRAINT renglon_gratis_con_motivo_ck CHECK (importe <> 0 OR origen = 'TARIFA' OR motivo_de_cortesia IS NOT NULL),
  CONSTRAINT renglon_cortesia_ck CHECK (motivo_de_cortesia IS NULL OR texto_de_catalogo_valido(motivo_de_cortesia, 200)),
  CONSTRAINT renglon_cortesia_solo_en_cero_ck CHECK (motivo_de_cortesia IS NULL OR importe = 0),
  CONSTRAINT renglon_estado_ck CHECK (estado IN ('VIGENTE', 'ANULADO')),
  CONSTRAINT renglon_anulacion_ck CHECK (
    (estado = 'ANULADO') = (anulado_por_pacto_id IS NOT NULL) AND (estado = 'ANULADO') = (motivo_de_anulacion IS NOT NULL)
  ),
  CONSTRAINT renglon_motivo_de_anulacion_ck CHECK (
    motivo_de_anulacion IS NULL OR motivo_de_anulacion IN ('AJUSTE', 'QUITADO', 'REPROGRAMADA', 'ESTADIA_CANCELADA', 'NO_SHOW')
  )
);
CREATE UNIQUE INDEX renglon_vigente_uk ON renglon_pactado (empresa_id, estadia_id, noche, producto_id, clave_de_ocupacion) NULLS NOT DISTINCT WHERE (estado = 'VIGENTE');
CREATE INDEX renglon_por_estadia_idx ON renglon_pactado (empresa_id, estadia_id, noche);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION pacto_de_precio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.hecho_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el precio lo pacta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'pacto_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION renglon_pactado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
BEGIN
  IF NEW.estado <> 'VIGENTE' OR NEW.liquidacion_id IS NOT NULL THEN
    RAISE EXCEPTION 'un renglón nace vigente y sin pasar a la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_nace_vigente';
  END IF;
  -- La estadía se toma FOR SHARE: reprogramarla o cancelarla a la vez espera, y después se ve.
  SELECT e.estado INTO v_estado FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado IN ('CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'una estadía cancelada o sin presentarse no lleva precio'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_estadia_sin_efecto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de un renglón es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_producto_vendible';
  END IF;
  IF NEW.valor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.valor_de_tarifa v WHERE v.id = NEW.valor_id AND v.empresa_id = NEW.empresa_id AND v.tarifa_id = NEW.tarifa_id
  ) THEN
    RAISE EXCEPTION 'el valor del renglón es de su tarifa'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_valor_de_su_tarifa';
  END IF;
  -- La copia de una noche ya marcada (ajustar su precio) conserva la marca: solo la de un pacto de noches no dormidas de esa estadía.
  IF NEW.no_dormida_por_pacto_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.pacto_de_precio p
     WHERE p.id = NEW.no_dormida_por_pacto_id AND p.empresa_id = NEW.empresa_id AND p.estadia_id = NEW.estadia_id AND p.tipo = 'NOCHES_NO_DORMIDAS'
  ) THEN
    RAISE EXCEPTION 'la marca de no dormida es de un pacto de noches no dormidas'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_marca_de_no_dormida';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION renglon_pactado_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (to_jsonb(NEW) - 'estado' - 'anulado_por_pacto_id' - 'motivo_de_anulacion' - 'liquidacion_id' - 'no_dormida_por_pacto_id')
     IS DISTINCT FROM (to_jsonb(OLD) - 'estado' - 'anulado_por_pacto_id' - 'motivo_de_anulacion' - 'liquidacion_id' - 'no_dormida_por_pacto_id')
     OR OLD.estado <> 'VIGENTE'
     OR NOT (
       -- anular
       (NEW.estado = 'ANULADO' AND NEW.liquidacion_id IS NOT DISTINCT FROM OLD.liquidacion_id AND NEW.no_dormida_por_pacto_id IS NOT DISTINCT FROM OLD.no_dormida_por_pacto_id)
       -- pasar a la cuenta
       OR (NEW.estado = 'VIGENTE' AND OLD.liquidacion_id IS NULL AND NEW.liquidacion_id IS NOT NULL
           AND NEW.anulado_por_pacto_id IS NULL AND NEW.motivo_de_anulacion IS NULL AND NEW.no_dormida_por_pacto_id IS NOT DISTINCT FROM OLD.no_dormida_por_pacto_id)
       -- marcar como no dormida
       OR (NEW.estado = 'VIGENTE' AND OLD.no_dormida_por_pacto_id IS NULL AND NEW.no_dormida_por_pacto_id IS NOT NULL
           AND NEW.anulado_por_pacto_id IS NULL AND NEW.motivo_de_anulacion IS NULL AND NEW.liquidacion_id IS NOT DISTINCT FROM OLD.liquidacion_id)
     ) THEN
    RAISE EXCEPTION 'un renglón no cambia: se anula, se pasa a la cuenta o se marca como no dormido, una vez'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_inmutable';
  END IF;
  IF OLD.no_dormida_por_pacto_id IS NULL AND NEW.no_dormida_por_pacto_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.pacto_de_precio p
     WHERE p.id = NEW.no_dormida_por_pacto_id AND p.empresa_id = NEW.empresa_id AND p.estadia_id = NEW.estadia_id AND p.tipo = 'NOCHES_NO_DORMIDAS'
  ) THEN
    RAISE EXCEPTION 'la marca de no dormida es de un pacto de noches no dormidas'
      USING ERRCODE = '23514', CONSTRAINT = 'renglon_marca_de_no_dormida';
  END IF;
  RETURN NEW;
END
$$;

-- R4 (diferido al COMMIT): el precio y la estadía no se contradicen. Se verifica desde las DOS tablas. Se lee la fila de ahora, no la del evento.
CREATE FUNCTION estadia_verificar_precio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estadia uuid;
  v_actual public.estadia%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'estadia' THEN
    v_estadia := NEW.id;
  ELSE
    v_estadia := NEW.estadia_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.renglon_pactado r WHERE r.estadia_id = v_estadia AND r.empresa_id = NEW.empresa_id AND r.estado = 'VIGENTE') THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_actual FROM public.estadia WHERE id = v_estadia AND empresa_id = NEW.empresa_id;
  IF v_actual.estado IN ('CANCELADA', 'NO_SHOW')
     OR v_actual.importe_pactado IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM public.renglon_pactado r
        WHERE r.estadia_id = v_estadia AND r.empresa_id = NEW.empresa_id AND r.estado = 'VIGENTE'
          AND (r.noche < v_actual.entrada
               -- R5: las dormidas (sin marca) son de [entrada, salida); las no dormidas, de la salida en adelante y con el huésped llegado.
               OR (r.no_dormida_por_pacto_id IS NULL AND r.noche >= v_actual.salida)
               OR (r.no_dormida_por_pacto_id IS NOT NULL AND (r.noche < v_actual.salida OR v_actual.estado NOT IN ('EN_CASA', 'FINALIZADA'))))
     ) THEN
    RAISE EXCEPTION 'el precio pactado no coincide con la estadía (estado, noches o importe suelto)'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER pacto_de_precio_alta BEFORE INSERT ON pacto_de_precio FOR EACH ROW EXECUTE FUNCTION pacto_de_precio_validar_alta();
CREATE TRIGGER pacto_de_precio_solo_insercion BEFORE UPDATE ON pacto_de_precio FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pacto_de_precio_sin_borrado BEFORE DELETE ON pacto_de_precio FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER pacto_de_precio_sin_truncate BEFORE TRUNCATE ON pacto_de_precio FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER renglon_pactado_alta BEFORE INSERT ON renglon_pactado FOR EACH ROW EXECUTE FUNCTION renglon_pactado_validar_alta();
CREATE TRIGGER renglon_pactado_cambio BEFORE UPDATE ON renglon_pactado FOR EACH ROW EXECUTE FUNCTION renglon_pactado_validar_cambio();
CREATE TRIGGER renglon_pactado_sin_borrado BEFORE DELETE ON renglon_pactado FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER renglon_pactado_sin_truncate BEFORE TRUNCATE ON renglon_pactado FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE CONSTRAINT TRIGGER renglon_precio_coherente AFTER INSERT OR UPDATE ON renglon_pactado
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_precio();
CREATE CONSTRAINT TRIGGER estadia_precio_coherente AFTER UPDATE ON estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_precio();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON pacto_de_precio, renglon_pactado FROM PUBLIC;
GRANT SELECT ON pacto_de_precio, renglon_pactado TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, tipo, huella, motivo, hecho_por, hecho_en) ON pacto_de_precio TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, estadia_id, pacto_id, noche, producto_id, clave_de_ocupacion, cantidad, importe, origen, tarifa_id, valor_id, origen_del_precio, motivo_de_cortesia, no_dormida_por_pacto_id)
  ON renglon_pactado TO pedernal_app;
GRANT UPDATE (estado, anulado_por_pacto_id, motivo_de_anulacion, no_dormida_por_pacto_id) ON renglon_pactado TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- Aislamiento: RLS activa y forzada, una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE pacto_de_precio ENABLE ROW LEVEL SECURITY;
ALTER TABLE pacto_de_precio FORCE ROW LEVEL SECURITY;
ALTER TABLE renglon_pactado ENABLE ROW LEVEL SECURITY;
ALTER TABLE renglon_pactado FORCE ROW LEVEL SECURITY;

CREATE POLICY pacto_app_leer ON pacto_de_precio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pacto_app_alta ON pacto_de_precio FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY renglon_app_leer ON renglon_pactado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY renglon_app_alta ON renglon_pactado FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY renglon_app_cambiar ON renglon_pactado FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
