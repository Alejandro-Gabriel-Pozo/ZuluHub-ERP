-- 0198_clase_nota_de_credito_de_venta: C1 (dueño, 17/12/2026): una nota de crédito de venta AUTORIZADA baja la deuda de la cuenta del cliente por su importe, con registro.
-- QUÉ HACE (aditiva: solo DATOS del catálogo; no crea tablas, no cambia filas ni restricciones existentes, no rellena nada):
--   Siembra la clase A_COBRAR `NOTA_DE_CREDITO_DE_VENTA` (−, sin detalle, SIN vencimiento) en `clase_de_asiento` (0092). Era la clase que «seguía cerrada» a propósito (clases.ts, 0182): se abre acá.
--   La copia en código es `src/modulos/saldos_de_partes/dominio/clases.ts` (la prueba de paridad falla si difieren).
-- `clase_de_asiento` es global, de solo inserción y con RLS FORZADA (0092): igual que 0106 y 0182, se suelta la fuerza solo mientras se siembra y se restituye en la misma transacción
--   (el dueño de Neon no es BYPASSRLS). `ON CONFLICT DO NOTHING`: correrla dos veces no duplica ni falla.
-- Reversión: `migraciones/reversiones/0198_revertir_clase_nota_de_credito_de_venta.sql` — FRENA si hay asientos de esa clase (avisar al dueño).
-- DEPENDE de 0092 (clase_de_asiento) y 0106 (las clases A_COBRAR de v1). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.clase_de_asiento') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relname = 'cuenta_del_cliente' AND relnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION '0198 necesita 0092 y 0106 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'NOTA_DE_CREDITO_DE_VENTA', '-', false, false)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;
