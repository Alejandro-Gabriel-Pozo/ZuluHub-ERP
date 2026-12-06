-- 0143_nivel_de_existencia_negativa_en_avisar: DEC-STK-011 y DEC-STK-014 (dueño, 05/12/2026): vender sin existencias avisa y pide confirmar, también en las empresas que no configuraron nada.
-- QUÉ HACE: por cada empresa SIN NINGUNA fila de `nivel_de_control` para `stock.existencia_negativa` (ni de la empresa ni de una sucursal) inserta UNA fila de empresa con `AVISAR`, y deja en un `RAISE NOTICE` cuántas fueron.
-- Es solo de DATOS y solo AGREGA: no cambia ninguna fila existente (las empresas que eligieron `PERMITIR` o `AVISAR`, de la empresa o de una sucursal, siguen igual), no toca el disparador `renglon_aplicar` de 0030
-- (hallazgo de 0086: no se reescribe) ni crea objetos. Con la fila, la aplicación y el disparador de la base leen lo mismo: sin ella el disparador permitiría lo que la aplicación pide confirmar.
-- El valor es el de nacimiento del catálogo (`nivelDeNacimientoDe("stock.existencia_negativa")`, `src/capacidades/controles/catalogo.ts`): acá va el literal porque la migración corre fuera del código.
-- TOCA a los clientes: lo que ve el cajero cambia en las empresas sin configuración. AVISAR AL DUEÑO antes de aplicarla en una base con clientes, con la lista de empresas que cambian:
--   SELECT e.id, e.razon_social, e.estado FROM empresa e
--    WHERE NOT EXISTS (SELECT 1 FROM nivel_de_control n WHERE n.empresa_id = e.id AND n.control = 'stock.existencia_negativa') ORDER BY e.razon_social;
-- Se puede repetir sin que cambie nada (la segunda vez ninguna empresa queda sin fila; `ON CONFLICT DO NOTHING` por si otra sesión la crea en el medio).
-- Reversión: `migraciones/reversiones/0143_revertir_nivel_de_existencia_negativa_en_avisar.sql`: borra SOLO las filas que esta migración insertó (las reconoce porque su `creado_en` es el instante exacto de esta
-- migración en el registro `migracion`, y siguen en la versión 1 y en `AVISAR`: una fila que alguien cambió después, o que creó él mismo, no se toca).
-- SUPUESTO (DEC-0763, igual que 0086): el rol que la corre evade RLS (superusuario o BYPASSRLS; `nivel_de_control` tiene RLS forzada); si no, la migración se frena antes de tocar nada.
-- DEPENDE de 0007 (`nivel_de_control`) y de 0001 (`empresa`). Probada por `test/integracion/niveles-de-control-existencia-negativa-migracion.test.ts`.

DO $$
DECLARE
  v_insertadas bigint;
BEGIN
  IF to_regclass('public.nivel_de_control') IS NULL OR to_regclass('public.empresa') IS NULL THEN
    RAISE EXCEPTION 'el nivel de existencia negativa en AVISAR requiere 0001 y 0007 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  -- `nivel_de_control` tiene RLS forzada: sin evadirla no se ven las filas de las empresas y se insertaría de más.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'esta migración necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, no ve las filas existentes' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.nivel_de_control (empresa_id, sucursal_id, control, nivel)
  SELECT e.id, NULL, 'stock.existencia_negativa', 'AVISAR'
    FROM public.empresa e
   WHERE NOT EXISTS (
     SELECT 1 FROM public.nivel_de_control n
      WHERE n.empresa_id = e.id AND n.control = 'stock.existencia_negativa'
   )
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_insertadas = ROW_COUNT;
  RAISE NOTICE 'existencia negativa en AVISAR: % empresa(s) sin configuración recibieron la fila', v_insertadas;
END
$$;
