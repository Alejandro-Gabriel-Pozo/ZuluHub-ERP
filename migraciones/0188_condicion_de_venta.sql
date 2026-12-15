-- 0188_condicion_de_venta: el COMPROBANTE guarda la CONDICIÓN DE VENTA que eligió quien emite (RG 1415, Anexo II, B.e: «Las condiciones de venta:
-- contado, cuenta corriente, etc.»). Decisión del dueño DEC-FIS-045 (15/12/2026, «B como en Arca»): se elige al emitir de la lista de Comprobantes en
-- línea (RCEL) de ARCA, casillas de selección MÚLTIPLE; no se calcula a partir del cobro. Fuente de la lista: la captura del paso 2 de RCEL,
-- `12-referencias-externas/arca-normas-de-comprobantes/rcel-condiciones-de-venta.md` del repositorio de documentos. Es dato del comprobante y de la
-- impresión: WSFE no tiene campo para esto y no cambia el pedido a ARCA ni el CAE.
--
-- Reglas de esta migración (las mismas de 0019 y 0022):
--  * Es ADITIVA y compatible hacia atrás: una columna nula SIN default en `comprobante` (no reescribe la tabla), una función inmutable de validación,
--    dos CHECK y un privilegio de INSERT por columna. No toca ninguna fila, función ni disparador existentes.
--  * Los comprobantes que ya existen (emitidos o en vuelo) quedan con `condicion_de_venta` NULA y se reimprimen igual que hoy: no se inventa una
--    condición que nadie eligió. Nada se rellena.
--  * El código anterior a esta migración sigue pudiendo emitir (sella la versión de representación 6 y no manda la columna): la obligación solo
--    alcanza a la versión 7 o mayor (V2). El código nuevo sella la 7 y siempre la manda.
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO en lo único que agrega (borra la condición elegida en cada comprobante, que no se
--    puede recomputar): `migraciones/reversiones/0188_revertir_condicion_de_venta.sql`. El ejecutor no lo aplica.
--  * Ninguna función SECURITY DEFINER; la función fija `search_path`. La corre el rol dueño de la base de Neon (sin superusuario).
--  * DEPENDE de 0009 (la tabla `comprobante`, su `version_de_representacion` y `comprobante_validar_cambio`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/fiscal-condicion-de-venta.test.ts`):
--  V1. `text[]` de CÓDIGOS estables (`CONDICIONES_DE_VENTA` de `src/primitivas/comprobante-fiscal/condicion-de-venta.ts` (fiscal la reexporta)); el texto visible lo da el catálogo.
--      `condicion_de_venta_valida` acepta solo un arreglo de una dimensión, no vacío, sin nulos ni repetidos, con valores de la lista y en el ORDEN
--      CANÓNICO de la lista (el mismo que normaliza el dominio: la huella de idempotencia no depende del orden en que se tildó). Lista de permitidos:
--      lo que no figura no pasa. Una prueba compara la lista de la base con la del dominio.
--  V2. Obligatoria desde la versión de representación 7 (`comprobante_condicion_de_venta_obligatoria_ck`): un comprobante que se imprime con la línea
--      no puede nacer sin ella (todo nace cerrado). Se agrega `NOT VALID` y se valida aparte: la validación recorre la tabla sin bloquear las
--      emisiones (SHARE UPDATE EXCLUSIVE) y no hay ninguna fila con versión 7 o mayor.
--  V3. Inmutable sin código nuevo: `comprobante_validar_cambio` (0009) compara todo el contenido (`to_jsonb`) salvo las columnas del estado; la
--      condición no es del estado, así que ni el dueño de la base puede cambiarla después de emitir.
--  V4. La aplicación recibe INSERT sobre la columna (la elige quien emite) y ningún UPDATE; ya lee `comprobante` entera con el SELECT de tabla de 0009.
--      Y EXECUTE sobre la función del CHECK (0001 quita EXECUTE a PUBLIC por defecto): sin él, ni el alta ni el cambio de estado pasan.

DO $$
BEGIN
  IF to_regprocedure('public.comprobante_validar_cambio()') IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = to_regclass('public.comprobante') AND attname = 'version_de_representacion' AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'la condición de venta requiere 0009_facturacion aplicada antes (falta la tabla comprobante o su versión de representación)'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Espejo de `CONDICIONES_DE_VENTA` (dominio), en el mismo orden: si cambia la lista, cambian las dos puntas (la prueba falla si difieren).
CREATE FUNCTION condicion_de_venta_valida(p_condicion text[]) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT array_ndims(p_condicion) = 1
     AND cardinality(p_condicion) >= 1
     AND p_condicion = ARRAY(
           SELECT c.valor
             FROM unnest(ARRAY['CONTADO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'CUENTA_CORRIENTE', 'CHEQUE',
                               'TRANSFERENCIA_BANCARIA', 'OTRA', 'OTROS_MEDIOS_ELECTRONICOS']::text[])
                  WITH ORDINALITY AS c(valor, orden)
            WHERE c.valor = ANY (p_condicion)
            ORDER BY c.orden)
$$;

ALTER TABLE comprobante
  ADD COLUMN condicion_de_venta text[] CONSTRAINT comprobante_condicion_de_venta_ck CHECK (
    condicion_de_venta IS NULL OR condicion_de_venta_valida(condicion_de_venta));

ALTER TABLE comprobante
  ADD CONSTRAINT comprobante_condicion_de_venta_obligatoria_ck CHECK (
    version_de_representacion < 7 OR condicion_de_venta IS NOT NULL) NOT VALID;
ALTER TABLE comprobante VALIDATE CONSTRAINT comprobante_condicion_de_venta_obligatoria_ck;

-- La función la evalúa el CHECK al insertar y al mover el estado (UPDATE): quien escribe `comprobante` necesita ejecutarla (como `texto_fiscal_valido`, 0009).
REVOKE ALL ON FUNCTION condicion_de_venta_valida(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION condicion_de_venta_valida(text[]) TO pedernal_app;
GRANT INSERT (condicion_de_venta) ON comprobante TO pedernal_app;
