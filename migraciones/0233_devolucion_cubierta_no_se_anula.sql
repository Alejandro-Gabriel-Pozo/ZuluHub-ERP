-- 0233_devolucion_cubierta_no_se_anula: una devolución que una nota de crédito VIGENTE cubre (0221) no se puede anular: volvería el stock y el descuento seguiría aplicado. Primero se anula la nota.
-- Falla cerrado (criterio del orquestador, 23/12/2026; hallazgo N4 de Usuario 0). ADITIVA: una función y un disparador; no toca datos ni filas existentes. Las devoluciones ya anuladas con una nota vigente no se
-- corrigen solas: las detecta `arquitectura/consultas-de-control/compras-devoluciones-anuladas-con-nota.sql`.
-- Concurrencia: toma el MISMO candado por devolución que el alta del vínculo (`devolucion_cubierta_validar_alta`): anular y cubrir a la vez se ordenan, y el segundo ve lo que hizo el primero.
-- Reversión: `migraciones/reversiones/0233_revertir_devolucion_cubierta_no_se_anula.sql`. DEPENDE de 0221.

DO $$
BEGIN
  IF to_regclass('public.devolucion_cubierta_por_nota') IS NULL THEN
    RAISE EXCEPTION '0233 necesita 0221 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.devolucion_cubierta_no_se_anula()') IS NOT NULL THEN
    RAISE EXCEPTION '0233 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION devolucion_cubierta_no_se_anula() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('nc-devolucion:' || OLD.empresa_id::text || ':' || OLD.id::text, 0));
  IF EXISTS (SELECT 1 FROM public.devolucion_cubierta_por_nota c
               JOIN public.comprobante_de_proveedor n ON n.id = c.nota_id AND n.empresa_id = c.empresa_id
              WHERE c.empresa_id = OLD.empresa_id AND c.devolucion_id = OLD.id AND n.estado = 'REGISTRADO') THEN
    RAISE EXCEPTION 'la devolución está cubierta por una nota de crédito vigente' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_cubierta_por_nota_vigente';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER devolucion_3_cubierta BEFORE UPDATE ON devolucion_a_proveedor FOR EACH ROW
  WHEN (OLD.estado = 'CONFIRMADA' AND NEW.estado = 'ANULADA') EXECUTE FUNCTION devolucion_cubierta_no_se_anula();
