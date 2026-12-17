-- 0199_nota_de_credito_aplicada_a_cuenta: C1 (dueño, 17/12/2026): una nota de crédito de venta AUTORIZADA baja la deuda del cliente por su importe (lo que sobra queda como saldo a favor).
-- Esta tabla es la MARCA de que una nota ya se aplicó (o de que no tenía efecto): una fila por nota de crédito y empresa. Es la clave de idempotencia (el barrido del cron y el trabajo a la vez,
-- un webhook repetido: uno inserta y el otro choca con la única) y el registro de cuánto se asignó a la cuenta del cliente (`asignado`: lo que Caja y Cuenta corriente no vuelven a usar para devolver).
--
-- Es ADITIVA: crea UNA tabla nueva y nada más; no cambia filas ni restricciones existentes y no rellena nada. Las notas ya autorizadas antes de esta migración NO se aplican solas
-- (regularizarlas es otro paso, con «ver» sin escribir y el OK del dueño): el barrido solo mira notas creadas desde la fecha de corte que fija el código al activarse.
-- Reglas: solo inserción (nadie recibe UPDATE ni DELETE y los disparadores los frenan aun al dueño), INSERT por columna, RLS activa y FORZADA con una política por comando, toda única con
--   `empresa_id`, claves foráneas COMPUESTAS entre tablas de empresa, `id` con `uuidv7()` (CLAUDE.md, desde 0180), ninguna función SECURITY DEFINER, `search_path` fijo y tablas con `public.`.
-- Cerradura de la base: una fila APLICADA cuadra (`asignado = imputado + excedente`, algo asignado, ticket y asiento) y una SIN_EFECTO no asigna nada ni cita asientos.
-- Reversión: `migraciones/reversiones/0199_revertir_nota_de_credito_aplicada_a_cuenta.sql` — FRENA si hay filas (son registros de lo asentado: no se descartan sin decisión del dueño).
-- DEPENDE de 0006 (comprobante), 0092 (libro de saldos) y 0198 (la clase). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.comprobante') IS NULL OR to_regclass('public.asiento_de_saldo') IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.clase_de_asiento WHERE sentido = 'A_COBRAR' AND clase = 'NOTA_DE_CREDITO_DE_VENTA')
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION '0199 necesita 0006, 0092 y 0198 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.nota_de_credito_aplicada_a_cuenta') IS NOT NULL THEN
    RAISE EXCEPTION 'la nota de crédito aplicada nace en 0199: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE nota_de_credito_aplicada_a_cuenta (
  id                   uuid NOT NULL DEFAULT uuidv7(),
  empresa_id           uuid NOT NULL,
  comprobante_id       uuid NOT NULL,                 -- la nota de crédito
  resultado            text NOT NULL,                 -- APLICADA | SIN_EFECTO
  motivo_sin_efecto    text,                          -- solo SIN_EFECTO: un código, no un texto que vea el cliente
  ticket_id            uuid,                          -- el ticket cuya factura corrige la nota (si lo hay)
  asignado             numeric(18,2) NOT NULL,        -- lo que la nota asignó a la cuenta del cliente = imputado + excedente
  imputado             numeric(18,2) NOT NULL,        -- lo que bajó la deuda del ticket
  excedente            numeric(18,2) NOT NULL,        -- lo que quedó como saldo a favor
  moneda               char(3) NOT NULL DEFAULT 'ARS',
  asiento_id           uuid,                          -- el asiento NOTA_DE_CREDITO_DE_VENTA (si se imputó algo)
  excedente_asiento_id uuid,                          -- el asiento CREDITO_A_FAVOR (si sobró algo)
  aplicada_por         uuid NOT NULL,                 -- la persona que emitió la nota
  aplicada_en          timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  creado_en            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nota_aplicada_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT nota_aplicada_comprobante_uk UNIQUE (empresa_id, comprobante_id),
  CONSTRAINT nota_aplicada_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT nota_aplicada_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante (id, empresa_id),
  CONSTRAINT nota_aplicada_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT nota_aplicada_excedente_fkey FOREIGN KEY (empresa_id, excedente_asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT nota_aplicada_persona_fkey FOREIGN KEY (aplicada_por) REFERENCES persona (id),
  CONSTRAINT nota_aplicada_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT nota_aplicada_resultado_ck CHECK (resultado IN ('APLICADA', 'SIN_EFECTO')),
  CONSTRAINT nota_aplicada_importes_ck CHECK (
    asignado >= 0 AND imputado >= 0 AND excedente >= 0 AND asignado <= 999999999.99 AND asignado = imputado + excedente
  ),
  CONSTRAINT nota_aplicada_motivo_ck CHECK (motivo_sin_efecto IS NULL OR motivo_sin_efecto ~ '^[A-Z_]{1,60}$'),
  -- Forma por resultado: APLICADA asigna algo, cita ticket y sus asientos; SIN_EFECTO no asigna nada ni cita asientos y dice por qué.
  CONSTRAINT nota_aplicada_forma_ck CHECK (
    (resultado = 'APLICADA' AND asignado > 0 AND ticket_id IS NOT NULL AND motivo_sin_efecto IS NULL
       AND (imputado > 0) = (asiento_id IS NOT NULL) AND (excedente > 0) = (excedente_asiento_id IS NOT NULL))
    OR
    (resultado = 'SIN_EFECTO' AND asignado = 0 AND asiento_id IS NULL AND excedente_asiento_id IS NULL AND motivo_sin_efecto IS NOT NULL)
  )
);
-- Lo que Caja y Cuenta corriente suman por ticket: Σ asignado de las filas APLICADA.
CREATE INDEX nota_aplicada_ticket_idx ON nota_de_credito_aplicada_a_cuenta (empresa_id, ticket_id) WHERE resultado = 'APLICADA';

-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER nota_aplicada_solo_insercion BEFORE UPDATE OR DELETE ON nota_de_credito_aplicada_a_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER nota_aplicada_sin_truncate BEFORE TRUNCATE ON nota_de_credito_aplicada_a_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
REVOKE ALL ON nota_de_credito_aplicada_a_cuenta FROM PUBLIC;
GRANT SELECT ON nota_de_credito_aplicada_a_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, resultado, motivo_sin_efecto, ticket_id, asignado, imputado, excedente, moneda, asiento_id, excedente_asiento_id, aplicada_por, aplicada_en)
  ON nota_de_credito_aplicada_a_cuenta TO pedernal_app;

ALTER TABLE nota_de_credito_aplicada_a_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE nota_de_credito_aplicada_a_cuenta FORCE ROW LEVEL SECURITY;
CREATE POLICY nota_aplicada_app_leer ON nota_de_credito_aplicada_a_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY nota_aplicada_app_alta ON nota_de_credito_aplicada_a_cuenta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
