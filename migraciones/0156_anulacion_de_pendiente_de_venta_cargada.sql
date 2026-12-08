-- 0156: anular un comprobante de venta cargado PENDIENTE_DE_COMPLETAR (CVC-2c, DEC-CVC-012; «anular también un pendiente», brief §6). Hallazgo de CVC-2c: 0154 no lo permitía. El pendiente trae solo el total y deja el desglose en NULL,
-- y `cvc_c_desglose_ck` solo admitía NULL con estado PENDIENTE_DE_COMPLETAR: pasarlo a ANULADO (transición que el disparador sí permite) fallaba con esa restricción, y un pendiente equivocado quedaba para siempre.
--
--   1. Reemplaza `cvc_c_desglose_ck` por una tabla cerrada: PENDIENTE_DE_COMPLETAR ⇒ los cuatro importes del desglose (neto gravado, no gravado, exento e IVA) en NULL; ANULADO ⇒ los cuatro en NULL (un pendiente anulado conserva lo que
--      tenía: solo el total) o los cuatro completos y cuadrados con el total (un registrado anulado); cualquier otro estado ⇒ completos y cuadrados. Un desglose PARCIAL no entra en ningún estado, y un «pendiente» con el desglose completo tampoco
--      (la 0154 sí lo dejaba pasar; ninguna vía de la aplicación lo produce, así que no hay filas que lo incumplan y, si las hubiera, la migración FALLA en vez de ignorarlas).
--   2. El viejo se saca y el nuevo se crea VALIDADO (sin NOT VALID) en la misma transacción de la migración: la base nunca queda sin la restricción ni con una a medias.
--
-- Solo relaja una restricción: ningún dato existente cambia ni se pierde, y todo lo que cumplía la anterior cumple la nueva. Anular un pendiente deja el rastro completo en las columnas que ya existen (anulado_por, anulado_en,
-- motivo_de_anulacion) y en la auditoría; no se borra nada. Los permisos, las políticas y los disparadores no se tocan.
-- Reversión: migraciones/reversiones/0156_revertir_anulacion_de_pendiente_de_venta_cargada.sql (frena si hay un ANULADO con el desglose en NULL: no se pierde su historia).
-- DEPENDE de 0154.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL THEN
    RAISE EXCEPTION 'la anulación de un pendiente de venta cargada requiere 0154 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_desglose_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
  (estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO') AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
  OR (estado <> 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva)
);
