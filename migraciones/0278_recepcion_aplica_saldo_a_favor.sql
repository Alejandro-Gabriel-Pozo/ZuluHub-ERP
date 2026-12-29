-- 0278_recepcion_aplica_saldo_a_favor: recepción (rol OPERADOR) puede aplicar el saldo a favor de un cliente (dueño, 29/12/2026, A-119: «Que recepción aplique el saldo a favor»).
-- Por qué hace falta una migración: la autoridad en ejecución es la versión vigente de la plantilla del rol, y la sincronización automática solo suma acciones NUEVAS; `aplicar_saldo_a_favor` ya existe.
-- Precedente que sigue: la siembra de plantillas de 0094 (`INSERT INTO version_de_plantilla (clave, numero, acciones, autor)`), con el mismo candado que la sincronización.
-- Las plantillas son de la plataforma (no de cada empresa): la versión nueva vale para todo OPERADOR. No toca roles propios ni ADMINISTRADOR ni otras acciones; no marca `accion_introducida`.
-- ADITIVA e idempotente: si la vigente ya la tiene, no escribe. «Deshacer» es una acción nueva y la reparte la sincronización (gerente y administrador). Sin SECURITY DEFINER.
-- Reversión: `migraciones/reversiones/0278_revertir_recepcion_aplica_saldo_a_favor.sql`.
-- DEPENDE de 0094.

DO $$
BEGIN
  IF to_regclass('public.version_de_plantilla') IS NULL THEN
    RAISE EXCEPTION '0278 necesita 0094 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

LOCK TABLE version_de_plantilla IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO version_de_plantilla (clave, numero, acciones, autor)
SELECT v.clave, v.numero + 1,
       (SELECT array_agg(a ORDER BY a COLLATE "C") FROM unnest(v.acciones || 'cuenta_corriente.aplicar_saldo_a_favor'::text) AS a),
       'migracion:0278'
  FROM (SELECT clave, numero, acciones FROM version_de_plantilla WHERE clave = 'OPERADOR' ORDER BY numero DESC LIMIT 1) AS v
 WHERE NOT ('cuenta_corriente.aplicar_saldo_a_favor' = ANY (v.acciones));
