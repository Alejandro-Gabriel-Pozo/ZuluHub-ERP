-- 0182_clases_a_cobrar_credito_a_favor_y_sena: T1b (cuenta del cliente: cobro parcial, saldo a favor y seña; plan v3 de Reservas, 14/12/2026).
-- QUÉ HACE (aditiva: solo DATOS del catálogo; no crea tablas, no cambia filas ni restricciones existentes, no rellena nada):
--   Siembra dos clases A_COBRAR en `clase_de_asiento` (0092), que nacieron cerradas («una clase no sembrada no se usa»):
--     · CREDITO_A_FAVOR (−, sin detalle, ADMITE vencimiento): lo que el cliente pagó de más y queda a su favor; el vencimiento lo pone quien lo registra
--       (hoy nadie: una cobranza a cuenta lo deja sin vencer; al cancelar una reserva el hotel elige, T7).
--     · SENA (−, sin detalle, NO admite vencimiento): la seña de una reserva (P-V3-1 = A, dueño 14/12/2026: clase propia, atada a la reserva, sin vencimiento).
--       Que no venza lo impone la base (`asiento_de_saldo_vencimiento_no_admitido`): un asiento SENA con `vence_el` se rechaza.
--   La copia en código es `src/modulos/saldos_de_partes/dominio/clases.ts` (la prueba de paridad falla si difieren).
-- `clase_de_asiento` es global, de solo inserción y con RLS FORZADA (0092): igual que 0106, se suelta la fuerza solo mientras se siembra y se restituye en la misma
--   transacción (el dueño de Neon no es BYPASSRLS). `ON CONFLICT DO NOTHING`: correrla dos veces no duplica ni falla.
-- Reversión: `migraciones/reversiones/0182_revertir_clases_a_cobrar_credito_a_favor_y_sena.sql` — FRENA si hay asientos de esas clases (avisar al dueño).
-- DEPENDE de 0092 (clase_de_asiento) y 0106 (las clases A_COBRAR de v1). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.clase_de_asiento') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relname = 'cuenta_del_cliente' AND relnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION '0182 necesita 0092 y 0106 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'CREDITO_A_FAVOR', '-', false, true),
  ('A_COBRAR', 'SENA', '-', false, false)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;
