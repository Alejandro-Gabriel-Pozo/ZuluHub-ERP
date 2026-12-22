-- 0212_conjunto_en_la_carta (numeración PROVISORIA: la fija quien integra): el interruptor «Sale en la carta» de una PROMOCIÓN (combo, clase de uso `CONJUNTO`) y que el rol público de la carta
-- la pueda leer. Decisión del dueño del 19/12/2026 («Sí a las cuatro. Sobre la c, pido una condición: que el cambio de ese interruptor quede registrado en la auditoría.»): una promoción sale en la
-- carta pública solo si el gerente lo prendió, en la sucursal que él elija y en la sección que él elija; en la carta se ve su nombre y su precio, nada más.
--
-- Es ADITIVA y compatible hacia atrás: UNA tabla nueva, UNA política nueva (de lectura, para un rol que no leía combos) y privilegios por columna. Ningún producto actual cambia de visibilidad:
-- `producto_publico_de_carta` (0044, 0149, 0174) NO se toca. El código anterior sigue andando (no conoce la tabla).
--
-- Reglas de esta migración (las mismas de 0001 a 0211):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0212_revertir_conjunto_en_la_carta.sql`. FRENA (55000) si hay alguna fila: son decisiones del dueño sobre su carta.
--  * Sin DELETE ni TRUNCATE (disparadores `sin_borrado`, ni para el dueño de la base): apagar es `sale = false`. Ninguna función SECURITY DEFINER; toda función fija `search_path`.
--  * RLS activa y FORZADA; una política por comando. Privilegios por columna. Toda clave foránea hacia una tabla de empresa es COMPUESTA con `empresa_id`: un combo, un local o una sección
--    de otra empresa no se pueden usar.
--  * La PK natural (empresa, sucursal, combo) hace imposible el estado doble; un alta repetida se resuelve con `ON CONFLICT` en la aplicación.
--  * DEPENDE de 0043 (carta pública), 0044 (rol público), 0181 (combos) y de `sin_borrado()`; se comprueba al empezar.
--
-- Decisiones de diseño (a probar con `test/integracion/conjunto-en-la-carta-migracion.test.ts`):
--  K1. El interruptor es un ESTADO por (sucursal, combo): «cada sucursal maneja su carta» (dueño, 12/12/2026). La sección en que sale vive acá, porque un combo no puede tener sección propia
--      (`producto_clase_sin_venta_ck`, 0181).
--  K2. El rol público ve el combo SOLO si hay una fila `sale` de ESA sucursal (la de la carta pedida) y el combo está activo. Lee de `producto` las mismas columnas que ya tenía otorgadas:
--      no se otorga ninguna columna nueva de `producto`.
--  K3. Para decidir si la promoción se ofrece (todo lo que lleva tiene que estar en la carta), el rol público lee el CONTENIDO del combo publicado: versión, lugares y platos candidatos,
--      solo columnas de ids y cantidades. No lee nada de un combo que no está publicado en esa carta, ni medidas, opciones, precios sellados ni lo vendido.

DO $$
BEGIN
  IF to_regclass('public.carta_publica') IS NULL OR to_regclass('public.disponibilidad_de_producto') IS NULL
     OR to_regclass('public.version_de_conjunto') IS NULL OR to_regclass('public.componente_de_conjunto') IS NULL
     OR to_regclass('public.candidato_de_componente') IS NULL OR to_regclass('public.seccion_de_carta') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL THEN
    RAISE EXCEPTION 'conjunto en la carta requiere 0043, 0044 y 0181 aplicadas antes (carta pública, disponibilidad y combos)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.conjunto_en_la_carta') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla conjunto_en_la_carta nace en 0212: ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE conjunto_en_la_carta (
  empresa_id          uuid        NOT NULL REFERENCES empresa (id),
  sucursal_id         uuid        NOT NULL,
  producto_id         uuid        NOT NULL,            -- el combo
  seccion_de_carta_id uuid        NOT NULL,            -- en qué sección de la carta sale
  sale                boolean     NOT NULL,            -- el interruptor: un ESTADO, no alterna
  actualizado_por     uuid        NOT NULL REFERENCES persona (id),
  actualizado_en      timestamptz NOT NULL,            -- el `ahora` del contexto
  version             integer     NOT NULL DEFAULT 1,
  CONSTRAINT conjunto_en_la_carta_pkey PRIMARY KEY (empresa_id, sucursal_id, producto_id),
  CONSTRAINT conjunto_en_la_carta_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT conjunto_en_la_carta_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT conjunto_en_la_carta_seccion_fkey FOREIGN KEY (seccion_de_carta_id, empresa_id) REFERENCES seccion_de_carta (id, empresa_id)
);

-- Solo un combo puede salir así; la identidad de la fila no cambia; la versión sube sola en cada cambio.
CREATE FUNCTION conjunto_en_la_carta_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.producto p
                  WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id AND p.clase_de_uso = 'CONJUNTO') THEN
    RAISE EXCEPTION 'solo una promoción (combo) puede salir en la carta con este interruptor'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_en_la_carta_solo_combos';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.producto_id IS DISTINCT FROM OLD.producto_id THEN
      RAISE EXCEPTION 'la promoción y el local de este interruptor no cambian'
        USING ERRCODE = '23514', CONSTRAINT = 'conjunto_en_la_carta_identidad_inmutable';
    END IF;
    NEW.version := OLD.version + 1;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER conjunto_en_la_carta_validacion BEFORE INSERT OR UPDATE ON conjunto_en_la_carta
  FOR EACH ROW EXECUTE FUNCTION conjunto_en_la_carta_validar();
CREATE TRIGGER conjunto_en_la_carta_sin_borrado BEFORE DELETE ON conjunto_en_la_carta
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER conjunto_en_la_carta_sin_truncate BEFORE TRUNCATE ON conjunto_en_la_carta
  FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

-- ---------------------------------------------------------------------------------------------
-- Privilegios por columna
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON conjunto_en_la_carta FROM PUBLIC;
GRANT SELECT ON conjunto_en_la_carta TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, producto_id, seccion_de_carta_id, sale, actualizado_por, actualizado_en) ON conjunto_en_la_carta TO pedernal_app;
GRANT UPDATE (seccion_de_carta_id, sale, actualizado_por, actualizado_en) ON conjunto_en_la_carta TO pedernal_app;
GRANT SELECT (empresa_id, sucursal_id, producto_id, seccion_de_carta_id, sale) ON conjunto_en_la_carta TO pedernal_publico;

-- K3: el contenido del combo, solo ids y cantidades (nada de medidas, opciones, quién lo creó ni lo vendido).
GRANT SELECT (id, empresa_id, producto_id, numero) ON version_de_conjunto TO pedernal_publico;
GRANT SELECT (empresa_id, version_id, posicion, tipo, producto_id, seccion_de_carta_id, candidatos) ON componente_de_conjunto TO pedernal_publico;
GRANT SELECT (empresa_id, version_id, posicion, producto_id) ON candidato_de_componente TO pedernal_publico;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE conjunto_en_la_carta ENABLE ROW LEVEL SECURITY;
ALTER TABLE conjunto_en_la_carta FORCE ROW LEVEL SECURITY;

CREATE POLICY conjunto_en_la_carta_app_leer ON conjunto_en_la_carta FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY conjunto_en_la_carta_app_alta ON conjunto_en_la_carta FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND actualizado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
CREATE POLICY conjunto_en_la_carta_app_cambiar ON conjunto_en_la_carta FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND actualizado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );

-- El rol público ve la fila solo si es de la carta pedida (misma empresa y misma sucursal) y está prendida.
CREATE POLICY conjunto_en_la_carta_publico_leer ON conjunto_en_la_carta FOR SELECT TO pedernal_publico
  USING (
    sale AND EXISTS (
      SELECT 1 FROM public.carta_publica c
       WHERE c.codigo = current_setting('app.codigo_de_carta', true)
         AND c.empresa_id = conjunto_en_la_carta.empresa_id AND c.sucursal_id = conjunto_en_la_carta.sucursal_id
    )
  );

-- K2: el combo prendido en ESTA carta, y activo. Aditiva: la política de los productos que se venden (VENDIBLE y REVENTA) no cambia.
CREATE POLICY conjunto_publico_de_carta ON producto FOR SELECT TO pedernal_publico
  USING (
    clase_de_uso = 'CONJUNTO' AND activo
    AND EXISTS (
      SELECT 1 FROM public.carta_publica c
        JOIN public.conjunto_en_la_carta e ON e.empresa_id = c.empresa_id AND e.sucursal_id = c.sucursal_id
       WHERE c.codigo = current_setting('app.codigo_de_carta', true)
         AND c.empresa_id = producto.empresa_id AND e.producto_id = producto.id AND e.sale
    )
  );

-- K3: el contenido, solo del combo publicado en esta carta.
CREATE POLICY version_de_conjunto_publico_de_carta ON version_de_conjunto FOR SELECT TO pedernal_publico
  USING (
    EXISTS (
      SELECT 1 FROM public.carta_publica c
        JOIN public.conjunto_en_la_carta e ON e.empresa_id = c.empresa_id AND e.sucursal_id = c.sucursal_id
       WHERE c.codigo = current_setting('app.codigo_de_carta', true)
         AND c.empresa_id = version_de_conjunto.empresa_id AND e.producto_id = version_de_conjunto.producto_id AND e.sale
    )
  );
CREATE POLICY componente_de_conjunto_publico_de_carta ON componente_de_conjunto FOR SELECT TO pedernal_publico
  USING (
    EXISTS (
      SELECT 1 FROM public.carta_publica c
        JOIN public.conjunto_en_la_carta e ON e.empresa_id = c.empresa_id AND e.sucursal_id = c.sucursal_id
        JOIN public.version_de_conjunto v ON v.empresa_id = e.empresa_id AND v.producto_id = e.producto_id
       WHERE c.codigo = current_setting('app.codigo_de_carta', true)
         AND c.empresa_id = componente_de_conjunto.empresa_id AND v.id = componente_de_conjunto.version_id AND e.sale
    )
  );
CREATE POLICY candidato_de_componente_publico_de_carta ON candidato_de_componente FOR SELECT TO pedernal_publico
  USING (
    EXISTS (
      SELECT 1 FROM public.carta_publica c
        JOIN public.conjunto_en_la_carta e ON e.empresa_id = c.empresa_id AND e.sucursal_id = c.sucursal_id
        JOIN public.version_de_conjunto v ON v.empresa_id = e.empresa_id AND v.producto_id = e.producto_id
       WHERE c.codigo = current_setting('app.codigo_de_carta', true)
         AND c.empresa_id = candidato_de_componente.empresa_id AND v.id = candidato_de_componente.version_id AND e.sale
    )
  );
