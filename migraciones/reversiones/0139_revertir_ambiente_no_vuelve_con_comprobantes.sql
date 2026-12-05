-- 0139_revertir_ambiente_no_vuelve_con_comprobantes: deshace 0139 (el disparador de ambiente del punto de venta vuelve al cuerpo de 0009).
--
-- NO borra ni cambia datos: solo devuelve la función a su cuerpo anterior. ATENCIÓN: sin 0139, volver un punto de venta de producción a
-- homologación sin números usados ya no lo frena un comprobante de producción PENDIENTE; si el código de VFCP-1 sigue desplegado, ese
-- comprobante quedaría «de otro ambiente» (no vale) y su documento podría facturarse otra vez. Revertir esto exige revertir también el código.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola
-- transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0139_revertir_ambiente_no_vuelve_con_comprobantes.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

CREATE OR REPLACE FUNCTION punto_de_venta_validar_ambiente() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.ambiente IS NOT DISTINCT FROM OLD.ambiente THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM public.serie_comprobante s
   WHERE s.empresa_id = OLD.empresa_id AND s.punto_de_venta_id = OLD.id
     FOR SHARE;
  IF EXISTS (
    SELECT 1 FROM public.serie_comprobante s
     WHERE s.empresa_id = OLD.empresa_id AND s.punto_de_venta_id = OLD.id AND s.estado = 'EN_CURSO'
  ) THEN
    RAISE EXCEPTION 'el punto de venta tiene un número en curso: su ambiente no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_ambiente_con_serie_en_curso';
  END IF;
  IF OLD.ambiente = 'PRODUCCION' AND EXISTS (
    SELECT 1 FROM public.serie_comprobante s
     WHERE s.empresa_id = OLD.empresa_id AND s.punto_de_venta_id = OLD.id AND s.ambiente = 'PRODUCCION'
       AND (s.ultimo_numero > 0 OR s.estado <> 'LIBRE')
  ) THEN
    RAISE EXCEPTION 'el punto de venta ya emitió en producción: no vuelve a homologación'
      USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_ambiente_no_vuelve';
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0139_ambiente_no_vuelve_con_comprobantes.sql';
  END IF;
END
$$;
