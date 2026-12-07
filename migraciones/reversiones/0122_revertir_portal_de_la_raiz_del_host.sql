-- 0122_revertir_portal_de_la_raiz_del_host: quita las tres políticas de lectura pública por host (tenant, empresa y portal). NO toca datos: no hay nada que perder. Con el código nuevo y esta reversión, la raíz de
-- un host de carta vuelve a su comportamiento de antes (lista de cartas del host de una empresa, o la página neutra en un host de marca): la lectura devuelve cero filas, cerrada. Revertir el código y la base juntos.
-- Se corre a mano, revisada, en una sola transacción. No usa CASCADE. Se puede repetir sin que cambie nada. Borra la fila de 0122 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0122_revertir_portal_de_la_raiz_del_host.sql
--     COMMIT;

DROP POLICY IF EXISTS portal_de_empresa_publico_de_host ON portal_de_empresa;
DROP POLICY IF EXISTS empresa_publico_de_host ON empresa;
DROP POLICY IF EXISTS tenant_publico_de_host ON tenant;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0122_portal_de_la_raiz_del_host.sql';
  END IF;
END
$$;
