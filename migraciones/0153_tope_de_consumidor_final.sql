-- 0153_tope_de_consumidor_final: PR-VFCP-TOPE-CF, el tope de la factura a consumidor final sin identificar (DEC-FIS-001, dueño 07/12 y 08/12/2026 según el brief).
-- QUÉ HACE (solo AGREGA; no cambia ninguna fila ni tabla existente):
--   1. Crea `tope_de_consumidor_final`: un parámetro GLOBAL de la plataforma (sin empresa), de solo inserción y con vigencia. Cada fila es una versión numerada del tope: importe en
--      centavos (ARS), `vigente_desde` (fecha civil de Argentina), la norma que lo fija, quién lo cargó, cuándo y por qué. Nada se edita ni se borra: una versión mal cargada se ANULA con
--      una fila espejo (`anula_a`) que repite sus datos, y la anterior vuelve a regir.
--   2. Disparador de alta: el número es exactamente el siguiente; una carga de una persona no puede ser retroactiva (`vigente_desde` no anterior al día de HOY en Argentina, UTC-3); una
--      anulación repite el importe, la moneda y la vigencia de lo que anula y solo anula una versión que no sea ella misma una anulación (y una sola vez: índice único).
--   3. Siembra la versión 1: $ 10.000.000 (1.000.000.000 centavos), ARS, desde el 29/05/2025, norma «RG 5700/2025», sin persona que la cargó (`cargado_por` y `motivo` en NULL: solo la
--      versión 1 puede no tenerlos). El bloqueo funciona desde el primer día sin consola de plataforma. La siembra es idempotente (solo inserta si la tabla está vacía).
--   4. Privilegios: la aplicación solo LEE (por columnas, con un contexto firmado); la plataforma lee e inserta (por columnas, nunca UPDATE ni DELETE) y solo un ADMIN con actor vigente;
--      `cargado_por` tiene que ser el actor de la sesión (no se carga en nombre de otro).
-- NO toca ninguna tabla existente y no migra datos.
-- Reversión: `migraciones/reversiones/0153_revertir_tope_de_consumidor_final.sql` — FRENA si hay filas cargadas por una persona (la sembrada no cuenta); sin ellas, borra todo lo de acá.
--   El código nuevo sin la tabla falla cerrado (no emite una factura sin identificar): revertir la migración exige revertir antes el código.
-- DEPENDE de 0001 (`solo_insercion`), 0004 (`app_actor_plataforma`, `plataforma_actor_vigente`, `admin_plataforma_con_rol`) y 0007 (`contexto_firmado`); se comprueba al empezar.
--   Probada por `test/integracion/tope-de-consumidor-final-migracion.test.ts`. Solo corre contra el Postgres local de las pruebas; nunca contra Neon.
-- La norma y el motivo repiten el largo y la lista de permitidos del código (`LARGO_MAXIMO_DE_LA_NORMA`, `CARACTERES_PERMITIDOS_DE_LA_NORMA` y la explicación del cierre): una prueba de paridad falla si difieren.

DO $$
BEGIN
  IF to_regproc('public.solo_insercion') IS NULL OR to_regproc('public.app_actor_plataforma') IS NULL
     OR to_regproc('public.plataforma_actor_vigente') IS NULL OR to_regproc('public.admin_plataforma_con_rol') IS NULL
     OR to_regproc('public.contexto_firmado') IS NULL THEN
    RAISE EXCEPTION '0153 necesita las migraciones 0001, 0004 y 0007 aplicadas' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE tope_de_consumidor_final (
  id                  uuid NOT NULL DEFAULT gen_random_uuid(),
  numero              integer NOT NULL,                -- consecutivo: 1, 2, 3...
  importe_en_centavos bigint NOT NULL,
  moneda              text NOT NULL,
  vigente_desde       date NOT NULL,                   -- fecha civil de Argentina (UTC-3)
  norma               text NOT NULL,                   -- «RG 5700/2025»
  cargado_por         text,                            -- el actor de plataforma; NULL solo en la fila sembrada
  cargado_en          timestamptz NOT NULL DEFAULT now(),
  motivo              text,                            -- obligatorio salvo en la fila sembrada
  anula_a             integer,                         -- el número de la versión que esta fila anula (espejo)
  CONSTRAINT tope_de_consumidor_final_pkey PRIMARY KEY (id),
  CONSTRAINT tope_de_consumidor_final_numero_uk UNIQUE (numero),
  CONSTRAINT tope_de_consumidor_final_numero_ck CHECK (numero > 0),
  CONSTRAINT tope_de_consumidor_final_importe_ck CHECK (importe_en_centavos > 0),
  CONSTRAINT tope_de_consumidor_final_moneda_ck CHECK (moneda = 'ARS'),
  -- La norma y el motivo declaran lo que se PERMITE (la regla del repositorio): la norma, letras, dígitos, espacio, «/», «.» y «-» (`LARGO_MAXIMO_DE_LA_NORMA` y `CARACTERES_PERMITIDOS_DE_LA_NORMA` en el código); el
  -- motivo, la MISMA forma que el de `diferencia_de_jornada_cerrada` (0152) y `movimiento_caja` (0027): recortado, de 1 a 500 y solo la lista de permitidos de la explicación del cierre. Una prueba de paridad falla si difieren.
  CONSTRAINT tope_de_consumidor_final_norma_ck CHECK (
    norma = btrim(norma) AND char_length(norma) BETWEEN 1 AND 100
    AND norma ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 /.-]+$'
  ),
  CONSTRAINT tope_de_consumidor_final_motivo_ck CHECK (
    motivo IS NULL OR (
      motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
      AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
    )
  ),
  -- Quién y por qué: solo la versión 1 (la sembrada) puede no tenerlos; cualquier otra los trae.
  CONSTRAINT tope_de_consumidor_final_origen_ck CHECK (
    (numero = 1 AND cargado_por IS NULL AND motivo IS NULL)
    OR (cargado_por IS NOT NULL AND cargado_por <> '' AND motivo IS NOT NULL)
  ),
  CONSTRAINT tope_de_consumidor_final_anula_ck CHECK (anula_a IS NULL OR anula_a < numero),
  CONSTRAINT tope_de_consumidor_final_anula_fkey FOREIGN KEY (anula_a) REFERENCES tope_de_consumidor_final (numero)
);
-- Una versión se anula UNA vez, aunque dos pedidos lleguen juntos.
CREATE UNIQUE INDEX tope_de_consumidor_final_anula_uk ON tope_de_consumidor_final (anula_a) WHERE anula_a IS NOT NULL;

CREATE FUNCTION tope_de_consumidor_final_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_siguiente integer;
  v_anulada   public.tope_de_consumidor_final%ROWTYPE;
BEGIN
  -- El número es exactamente el siguiente. Dos cargas a la vez con el mismo número chocan en la única: una entra y la otra reintenta con el siguiente.
  SELECT coalesce(max(t.numero), 0) + 1 INTO v_siguiente FROM public.tope_de_consumidor_final t;
  IF NEW.numero IS DISTINCT FROM v_siguiente THEN
    RAISE EXCEPTION 'el número del tope tiene que ser %', v_siguiente
      USING ERRCODE = '23514', CONSTRAINT = 'tope_de_consumidor_final_numero_invalido';
  END IF;

  IF NEW.anula_a IS NOT NULL THEN
    -- La fila espejo repite los datos de lo que anula (así la tabla se lee sola) y no anula otra anulación.
    SELECT * INTO v_anulada FROM public.tope_de_consumidor_final t WHERE t.numero = NEW.anula_a;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'la versión % del tope no existe', NEW.anula_a
        USING ERRCODE = '23514', CONSTRAINT = 'tope_de_consumidor_final_anula_invalida';
    END IF;
    IF v_anulada.anula_a IS NOT NULL
       OR v_anulada.importe_en_centavos IS DISTINCT FROM NEW.importe_en_centavos
       OR v_anulada.moneda IS DISTINCT FROM NEW.moneda
       OR v_anulada.vigente_desde IS DISTINCT FROM NEW.vigente_desde THEN
      RAISE EXCEPTION 'una anulación repite los datos de la versión que anula y no anula otra anulación'
        USING ERRCODE = '23514', CONSTRAINT = 'tope_de_consumidor_final_anula_invalida';
    END IF;
  ELSIF NEW.cargado_por IS NOT NULL THEN
    -- Una carga de una persona no es retroactiva: rige desde hoy (día civil de Argentina) o más tarde. La fila sembrada (sin persona) sí lo es: la norma es de mayo de 2025.
    IF NEW.vigente_desde < (NEW.cargado_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date THEN
      RAISE EXCEPTION 'el tope no puede regir desde un día anterior a hoy'
        USING ERRCODE = '23514', CONSTRAINT = 'tope_de_consumidor_final_retroactivo';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tope_de_consumidor_final_alta BEFORE INSERT ON tope_de_consumidor_final
  FOR EACH ROW EXECUTE FUNCTION tope_de_consumidor_final_validar_alta();
CREATE TRIGGER tope_de_consumidor_final_solo_insercion BEFORE UPDATE OR DELETE ON tope_de_consumidor_final
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER tope_de_consumidor_final_sin_truncate BEFORE TRUNCATE ON tope_de_consumidor_final
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- La versión 1, sembrada antes de activar la seguridad por fila. Solo si la tabla está vacía: repetir la migración no agrega otra.
INSERT INTO tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma)
  SELECT 1, 1000000000, 'ARS', DATE '2025-05-29', 'RG 5700/2025'
  WHERE NOT EXISTS (SELECT 1 FROM tope_de_consumidor_final);

-- Privilegios: la aplicación solo lee lo que necesita; la plataforma lee e inserta. Nadie recibe UPDATE ni DELETE.
REVOKE ALL ON tope_de_consumidor_final FROM PUBLIC;
GRANT SELECT (numero, importe_en_centavos, moneda, vigente_desde, anula_a) ON tope_de_consumidor_final TO pedernal_app;
GRANT SELECT ON tope_de_consumidor_final TO pedernal_plataforma;
GRANT INSERT (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a) ON tope_de_consumidor_final TO pedernal_plataforma;

ALTER TABLE tope_de_consumidor_final ENABLE ROW LEVEL SECURITY;
ALTER TABLE tope_de_consumidor_final FORCE ROW LEVEL SECURITY;

-- Es un dato global (igual para todas las empresas): la aplicación lo lee con un contexto firmado, sin filtrar por empresa.
CREATE POLICY tope_de_consumidor_final_app_leer ON tope_de_consumidor_final FOR SELECT TO pedernal_app
  USING ((SELECT contexto_firmado()) IS NOT NULL);
CREATE POLICY tope_de_consumidor_final_plataforma_leer ON tope_de_consumidor_final FOR SELECT TO pedernal_plataforma USING (true);
CREATE POLICY tope_de_consumidor_final_plataforma_alta ON tope_de_consumidor_final FOR INSERT TO pedernal_plataforma
  WITH CHECK (cargado_por = (SELECT app_actor_plataforma()));

-- Restrictivas (como las de 0007 y 0089): sin un actor vigente no ve nada, y solo un ADMIN escribe.
CREATE POLICY tope_de_consumidor_final_plataforma_con_actor ON tope_de_consumidor_final AS RESTRICTIVE FOR SELECT
  TO pedernal_plataforma USING ((SELECT plataforma_actor_vigente()));
CREATE POLICY tope_de_consumidor_final_plataforma_admin_alta ON tope_de_consumidor_final AS RESTRICTIVE FOR INSERT
  TO pedernal_plataforma WITH CHECK ((SELECT admin_plataforma_con_rol(ARRAY['ADMIN'])));
