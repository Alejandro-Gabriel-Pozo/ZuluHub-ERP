-- 0483_lectura_publica_del_alojamiento: el sitio puede mostrar los tipos de habitación. Solo SELECT, y solo con host SITIO activo, sitio publicado e interruptor prendido. ADITIVA.
DO $$
BEGIN
  IF to_regclass('public.sitio_de_empresa') IS NULL OR to_regclass('public.categoria_de_recurso') IS NULL OR to_regclass('public.capacidad_de_categoria') IS NULL
     OR to_regclass('public.recurso') IS NULL OR to_regclass('public.categoria_del_recurso') IS NULL THEN
    RAISE EXCEPTION '0483 requiere 0168 y 0482 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sitio_de_empresa' AND policyname = 'sitio_de_empresa_publico_de_sitio') THEN
    RAISE EXCEPTION '0483 requiere 0482 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El interruptor nace apagado.
ALTER TABLE sitio_de_empresa ADD COLUMN mostrar_alojamiento boolean NOT NULL DEFAULT false;
GRANT UPDATE (mostrar_alojamiento) ON sitio_de_empresa TO pedernal_app;
GRANT SELECT (mostrar_alojamiento) ON sitio_de_empresa TO pedernal_publico;

GRANT SELECT (id, empresa_id, sucursal_id, nombre, encuadre, activa) ON categoria_de_recurso TO pedernal_publico;
GRANT SELECT (empresa_id, categoria_id, vigente_desde, plazas) ON capacidad_de_categoria TO pedernal_publico;
GRANT SELECT (id, empresa_id, activo_desde, inactivo_desde) ON recurso TO pedernal_publico;
GRANT SELECT (empresa_id, recurso_id, categoria_id, vigente_desde) ON categoria_del_recurso TO pedernal_publico;

-- La puerta, escrita una vez: el tipo activo de HOSPEDAJE de la empresa del sitio, con sitio publicado (lo exige la política del sitio), interruptor prendido y host SITIO activo.
-- Las otras tres tablas cuelgan de esta: solo se ve lo de un tipo que se ve.
CREATE POLICY categoria_de_recurso_publico_de_sitio ON categoria_de_recurso FOR SELECT TO pedernal_publico
  USING (
    activa AND encuadre = 'HOSPEDAJE'
    AND empresa_id::text = current_setting('app.empresa_del_sitio', true)
    -- La misma «sucursal visible» que el sitio (0482): abierta (`sucursal_publico_de_sitio`: activa) y con su tarjeta del portal sin ocultar (`portal_tarjeta_publico_de_sitio`: visible).
    AND EXISTS (SELECT 1 FROM public.sucursal u WHERE u.id = categoria_de_recurso.sucursal_id AND u.empresa_id = categoria_de_recurso.empresa_id AND u.activa)
    AND EXISTS (
      SELECT 1 FROM public.portal_tarjeta t
       WHERE t.sucursal_id = categoria_de_recurso.sucursal_id AND t.empresa_id = categoria_de_recurso.empresa_id AND t.visible
    )
    AND EXISTS (SELECT 1 FROM public.sitio_de_empresa s WHERE s.empresa_id = categoria_de_recurso.empresa_id AND s.mostrar_alojamiento)
    AND EXISTS (
      SELECT 1 FROM public.dominio d
       WHERE d.duenio_empresa_id = categoria_de_recurso.empresa_id AND d.superficie = 'SITIO' AND d.estado = 'ACTIVO'
    )
  );
CREATE POLICY capacidad_de_categoria_publico_de_sitio ON capacidad_de_categoria FOR SELECT TO pedernal_publico
  USING (EXISTS (
    SELECT 1 FROM public.categoria_de_recurso c
     WHERE c.id = capacidad_de_categoria.categoria_id AND c.empresa_id = capacidad_de_categoria.empresa_id
  ));
CREATE POLICY categoria_del_recurso_publico_de_sitio ON categoria_del_recurso FOR SELECT TO pedernal_publico
  USING (EXISTS (
    SELECT 1 FROM public.categoria_de_recurso c
     WHERE c.id = categoria_del_recurso.categoria_id AND c.empresa_id = categoria_del_recurso.empresa_id
  ));
CREATE POLICY recurso_publico_de_sitio ON recurso FOR SELECT TO pedernal_publico
  USING (EXISTS (
    SELECT 1 FROM public.categoria_del_recurso a WHERE a.recurso_id = recurso.id AND a.empresa_id = recurso.empresa_id
  ));
