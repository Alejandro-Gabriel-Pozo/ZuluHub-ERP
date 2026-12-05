-- 0139_ambiente_no_vuelve_con_comprobantes: un punto de venta que ya tiene un comprobante de PRODUCCION no vuelve a HOMOLOGACION (VFCP-1).
--
-- Por qué: desde VFCP-1 un comprobante solo vale para su documento si su ambiente es el que tiene HOY su punto de venta (`motivoDeNoVigencia`,
-- `DE_OTRO_AMBIENTE`: lo emitido en pruebas por un punto de venta que ya pasó a producción deja de contar como factura). Eso supone que de
-- producción no se vuelve. El disparador de 0009 solo lo impedía si la serie de producción ya había usado un número (`ultimo_numero > 0` o
-- serie no `LIBRE`): un comprobante de producción todavía PENDIENTE (sin número) no lo frenaba, y volver a pruebas lo habría dejado «de otro
-- ambiente» y su documento habría vuelto a poder facturarse (doble factura real). Ahora lo frena también cualquier comprobante de producción del
-- punto de venta, en cualquier estado. El código ya lo prohibía siempre (QF2, dueño 2026-10-13: «haya emitido o no»); esto lo lleva a la base.
--
-- Es ADITIVA y compatible hacia atrás: solo reemplaza el cuerpo de la función del disparador `punto_de_venta_ambiente` (0009) agregando una
-- condición MÁS ESTRICTA al mismo error (`punto_de_venta_ambiente_no_vuelve`). No cambia ninguna fila ni ninguna tabla. Una base donde ya hay un
-- punto de venta en producción con comprobantes de producción sigue como está: la condición solo se evalúa al intentar CAMBIAR el ambiente.
-- Reversión: migraciones/reversiones/0139_revertir_ambiente_no_vuelve_con_comprobantes.sql (devuelve el cuerpo de 0009; no toca datos).
--
-- Concurrencia: `comprobante_validar_alta` toma el punto de venta con FOR SHARE antes de leer su ambiente y este disparador corre con la fila del
-- punto de venta ya tomada para escribir: un alta de producción y la vuelta a pruebas se turnan, y el que llega segundo lo ve (o el alta falla
-- por `comprobante_alta_invalida`, o la vuelta falla por esta restricción).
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
  IF OLD.ambiente = 'PRODUCCION' AND (
    EXISTS (
      SELECT 1 FROM public.serie_comprobante s
       WHERE s.empresa_id = OLD.empresa_id AND s.punto_de_venta_id = OLD.id AND s.ambiente = 'PRODUCCION'
         AND (s.ultimo_numero > 0 OR s.estado <> 'LIBRE')
    )
    OR EXISTS (
      SELECT 1 FROM public.comprobante c
       WHERE c.empresa_id = OLD.empresa_id AND c.punto_de_venta_id = OLD.id AND c.ambiente = 'PRODUCCION'
    )
  ) THEN
    RAISE EXCEPTION 'el punto de venta ya emitió en producción: no vuelve a homologación'
      USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_ambiente_no_vuelve';
  END IF;
  RETURN NEW;
END
$$;
