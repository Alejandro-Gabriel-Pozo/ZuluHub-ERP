-- 0204_medio_de_pago_unico_por_tipo (DEC-CAJ-125; dueño, 17/12/2026): una empresa tiene UN solo medio de pago por tipo (tarjeta de débito, tarjeta de crédito, QR y transferencia),
-- como ya tenía el efectivo; «Otro» queda libre (varios, cada uno con su nombre de texto libre).
-- QUÉ HACE, solo AGREGANDO: un índice único parcial (empresa_id, tipo) para los tipos TARJETA_DEBITO, TARJETA_CREDITO, QR y TRANSFERENCIA. Cuenta también los medios INACTIVOS (SUPUESTO, DEC-CAJ-125):
-- uno desactivado se reactiva, no se crea otro. NO toca ni borra `medio_de_pago_efectivo_uk` (el efectivo sigue con su índice y su error), `medio_de_pago_nombre_uk` ni `medio_de_pago_sin_nombre_uk`.
-- FALLA CERRADA: si alguna empresa ya tiene dos o más medios de un mismo tipo único, ABORTA con 55000 y un mensaje con la cantidad; no borra, no fusiona y no cambia ninguna fila (hay que resolver a mano con el dueño).
-- Reversión: `migraciones/reversiones/0204_revertir_medio_de_pago_unico_por_tipo.sql` (quita el índice; no hay datos que perder).
-- DEPENDE de 0027 (medio_de_pago). Necesita el rol dueño de la base (que evada RLS: `medio_de_pago` tiene RLS forzada y sin eso el control no vería las filas de las empresas).

DO $$
DECLARE
  v_repetidos bigint;
BEGIN
  IF to_regclass('public.medio_de_pago') IS NULL THEN
    RAISE EXCEPTION 'el medio único por tipo requiere 0027 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.medio_de_pago_tipo_unico_uk') IS NOT NULL THEN
    RAISE EXCEPTION '0204 ya está aplicada (existe medio_de_pago_tipo_unico_uk)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0204 necesita un rol que evada RLS para controlar los medios de todas las empresas' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_repetidos FROM (
    SELECT empresa_id, tipo FROM public.medio_de_pago
     WHERE tipo NOT IN ('EFECTIVO', 'OTRO')
     GROUP BY empresa_id, tipo HAVING count(*) > 1
  ) d;
  IF v_repetidos > 0 THEN
    RAISE EXCEPTION 'hay % combinaciones de empresa y tipo de medio de pago con más de un medio: no se aplica 0204 ni se cambia ninguna fila; hay que resolverlo a mano antes', v_repetidos
      USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE UNIQUE INDEX medio_de_pago_tipo_unico_uk ON public.medio_de_pago (empresa_id, tipo)
  WHERE tipo NOT IN ('EFECTIVO', 'OTRO');
