-- 0142_motivo_de_diferencia_de_total: guarda el motivo con que se cargó un comprobante cuyo total del papel difiere del calculado por más que el tope (Compras, COM-02; decisión del dueño del 05/12/2026: hasta $ 1 por cada alícuota distinta
-- pasa solo, con el aviso; más que eso exige un motivo y queda registrado quién lo cargó y cuándo).
-- ADITIVA: una columna nueva, nula, sin valor por defecto y sin reescribir la tabla; lo cargado antes queda en nulo y no se revalida (el código de antes la ignora). No cambia ni borra ningún dato.
--  * `motivo_de_diferencia_de_total`: el motivo (1 a 500 caracteres, como los demás motivos del módulo). La base impide un motivo cuando el total del papel es igual al calculado. Que un total fuera del tope lleve motivo NO lo puede
--    garantizar la base (el tope depende de las alícuotas, que viven en otra tabla): lo garantiza el servidor en un solo lugar, y no se pone una restricción que obligue a lo ya cargado.
--  * Quién y cuándo = `registrado_por` y `registrado_en` de la misma fila (la tabla es de solo inserción salvo el estado y la anulación). La diferencia no se guarda aparte: se deriva de los dos totales que ya se guardan.
--  * PRIVILEGIOS MÍNIMOS: el rol de la aplicación puede ESCRIBIR la columna al insertar (por columna, como 0037, 0130 y 0137); nada de UPDATE ni DELETE.
-- Reversión aparte y revisada: `migraciones/reversiones/0142_revertir_motivo_de_diferencia_de_total.sql` (FRENA si hay motivos guardados: borrarlos perdería quién justificó cada diferencia).
-- DEPENDE de 0037 (la tabla del comprobante); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL THEN
    RAISE EXCEPTION '0142 necesita el comprobante del proveedor (0037) aplicado antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'motivo_de_diferencia_de_total') THEN
    RAISE EXCEPTION '0142: motivo_de_diferencia_de_total ya existe; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN motivo_de_diferencia_de_total text
    CONSTRAINT cp_motivo_diferencia_ck CHECK (motivo_de_diferencia_de_total IS NULL OR texto_de_catalogo_valido(motivo_de_diferencia_de_total, 500))
    CONSTRAINT cp_motivo_diferencia_hay_ck CHECK (motivo_de_diferencia_de_total IS NULL OR total_segun_factura <> total_calculado);

GRANT INSERT (motivo_de_diferencia_de_total) ON comprobante_de_proveedor TO pedernal_app;
