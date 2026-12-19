-- 0210_nota_de_credito_sobre_factura_cargada: B (dueño, 18/12/2026: «Un cargo en cuenta corriente»; DEC-CCL-022): una nota de crédito AUTORIZADA que corrige una factura emitida a mano y ya cargada a la cuenta del
-- cliente (0209) baja lo que el cliente debe de ESA factura, con el mismo registro que las notas de un ticket (0199): la marca `nota_de_credito_aplicada_a_cuenta` ahora puede citar la FACTURA en vez del ticket.
--
-- Es ADITIVA y compatible hacia atrás: agrega UNA columna nullable (`factura_id`), un índice, un disparador de validación y cambia la CHECK de forma para admitir ticket O factura (las filas existentes cumplen la nueva sin
-- tocarlas: todas citan ticket y ninguna factura). No reescribe ni borra datos.
-- Cerraduras de la base (no confía en que el caso de uso lo haya mirado): la fila que cita factura la inserta la persona del contexto que emitió la nota; la nota es una NOTA_CREDITO AUTORIZADA cuyo asociado es esa
-- factura; la factura está CARGADA a la cuenta; los asientos citados son los de ESA nota (clase, importe, parte y origen); y lo asignado de todas las notas de la factura no supera su total (se serializa por factura con
-- un candado de aviso de la transacción).
-- Reversión: `migraciones/reversiones/0210_revertir_nota_de_credito_sobre_factura_cargada.sql` — FRENA si hay filas que citan una factura (son registros de lo asentado en la cuenta de un cliente).
-- DEPENDE de 0199 y 0209. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.nota_de_credito_aplicada_a_cuenta') IS NULL OR to_regclass('public.factura_cargada_a_cuenta') IS NULL THEN
    RAISE EXCEPTION '0210 necesita 0199 y 0209 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'nota_de_credito_aplicada_a_cuenta' AND column_name = 'factura_id') THEN
    RAISE EXCEPTION 'la nota sobre factura nace en 0210: la columna ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE nota_de_credito_aplicada_a_cuenta ADD COLUMN factura_id uuid;  -- la factura cargada a cuenta cuya deuda baja la nota (si no es de un ticket)
ALTER TABLE nota_de_credito_aplicada_a_cuenta
  ADD CONSTRAINT nota_aplicada_factura_fkey FOREIGN KEY (factura_id, empresa_id) REFERENCES comprobante (id, empresa_id);

ALTER TABLE nota_de_credito_aplicada_a_cuenta DROP CONSTRAINT nota_aplicada_forma_ck;
ALTER TABLE nota_de_credito_aplicada_a_cuenta ADD CONSTRAINT nota_aplicada_forma_ck CHECK (
  (resultado = 'APLICADA' AND asignado > 0 AND (ticket_id IS NOT NULL) <> (factura_id IS NOT NULL) AND motivo_sin_efecto IS NULL
     AND (imputado > 0) = (asiento_id IS NOT NULL) AND (excedente > 0) = (excedente_asiento_id IS NOT NULL))
  OR
  (resultado = 'SIN_EFECTO' AND asignado = 0 AND asiento_id IS NULL AND excedente_asiento_id IS NULL AND motivo_sin_efecto IS NOT NULL AND factura_id IS NULL)
);

-- Lo que sumamos por factura: Σ asignado de las filas APLICADA.
CREATE INDEX nota_aplicada_factura_idx ON nota_de_credito_aplicada_a_cuenta (empresa_id, factura_id) WHERE resultado = 'APLICADA' AND factura_id IS NOT NULL;

CREATE FUNCTION nota_aplicada_factura_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_nota record;
  v_factura record;
  v_marca record;
  v_asiento record;
  v_ya numeric(18,2);
BEGIN
  IF NEW.factura_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.aplicada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la nota la aplica a la cuenta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_persona_del_contexto';
  END IF;
  SELECT c.clase, c.estado, c.comprobante_asociado_id, c.creado_por INTO v_nota
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_nota.clase IS DISTINCT FROM 'NOTA_CREDITO' OR v_nota.estado IS DISTINCT FROM 'AUTORIZADO'
     OR v_nota.comprobante_asociado_id IS DISTINCT FROM NEW.factura_id OR v_nota.creado_por IS DISTINCT FROM NEW.aplicada_por THEN
    RAISE EXCEPTION 'la nota tiene que ser una nota de crédito autorizada de esa factura, aplicada por quien la emitió'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_nota_valida';
  END IF;
  SELECT c.total, c.receptor_parte_id INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.factura_id AND c.empresa_id = NEW.empresa_id;
  SELECT f.resultado, f.asiento_id INTO v_marca
    FROM public.factura_cargada_a_cuenta f WHERE f.comprobante_id = NEW.factura_id AND f.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_marca.resultado IS DISTINCT FROM 'CARGADA' OR v_factura.receptor_parte_id IS NULL THEN
    RAISE EXCEPTION 'la factura de la nota tiene que estar cargada a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_cargada';
  END IF;
  IF NEW.asiento_id IS NOT NULL THEN
    SELECT a.sentido, a.clase, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
      FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
    IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'NOTA_DE_CREDITO_DE_VENTA'
       OR v_asiento.importe IS DISTINCT FROM -NEW.imputado OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id
       OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'el asiento de la nota tiene que ser el de ESA nota, al cliente de la factura y por lo imputado'
        USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_asiento_valido';
    END IF;
  END IF;
  IF NEW.excedente_asiento_id IS NOT NULL THEN
    SELECT a.sentido, a.clase, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
      FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.excedente_asiento_id;
    IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CREDITO_A_FAVOR'
       OR v_asiento.importe IS DISTINCT FROM -NEW.excedente OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id
       OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'el saldo a favor de la nota tiene que ser el de ESA nota, al cliente de la factura y por el excedente'
        USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_excedente_valido';
    END IF;
  END IF;
  -- Las notas de una misma factura se turnan: el candado dura hasta el fin de la transacción y la suma ya ve lo confirmado por las anteriores.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::text || NEW.factura_id::text, 0));
  SELECT coalesce(sum(n.asignado), 0) INTO v_ya FROM public.nota_de_credito_aplicada_a_cuenta n
    WHERE n.empresa_id = NEW.empresa_id AND n.factura_id = NEW.factura_id AND n.resultado = 'APLICADA';
  IF v_ya + NEW.asignado > v_factura.total THEN
    RAISE EXCEPTION 'las notas de una factura no asignan a la cuenta más que su total'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_tope';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER nota_aplicada_factura_validar BEFORE INSERT ON nota_de_credito_aplicada_a_cuenta
  FOR EACH ROW EXECUTE FUNCTION nota_aplicada_factura_validar();
REVOKE ALL ON FUNCTION nota_aplicada_factura_validar() FROM PUBLIC;

-- INSERT por columna: se suma la nueva, nada más.
GRANT INSERT (factura_id) ON nota_de_credito_aplicada_a_cuenta TO pedernal_app;
