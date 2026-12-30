-- 0270_dar_cortesias: cargar algo a $ 0 pasa a tener permiso propio, `cortesias.dar` (dueño, 17/12 y 29/12/2026, DEC-VEN-182 y DEC-VEN-192).
-- Las plantillas de la plataforma (gerente, administrador y operador) lo reciben solas: es una acción NUEVA y la sincronización la suma. Los roles PROPIOS de cada empresa no se sincronizan:
-- sin esta migración, quien hoy vende con un rol propio dejaría de poder vender lo que está en $ 0. A cada rol propio cuya versión vigente tiene «agregar a una cuenta» (`cuentas.agregar_linea`)
-- se le agrega una versión con el permiso nuevo. A las empresas que ya existen no se les cambia lo que pueden hacer (dueño, 29/12/2026, A-112 punto 23).
-- `creado_por` no admite vacío y no se inventa un usuario: la versión nueva repite el de la versión anterior. `creado_en` es el de la transacción, el mismo de `migracion.aplicada_en`:
-- así se distinguen de las que hizo una persona (y así las encuentra la reversión).
-- ADITIVA e idempotente. Sin SECURITY DEFINER. Reversión: `migraciones/reversiones/0270_revertir_dar_cortesias.sql`. DEPENDE de 0094.
DO $$
BEGIN
  IF to_regclass('public.version_de_rol') IS NULL THEN
    RAISE EXCEPTION '0270 necesita 0094 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

LOCK TABLE version_de_rol IN SHARE ROW EXCLUSIVE MODE;

-- Las dos tablas tienen RLS FORZADA y ninguna política para el dueño de la base sin BYPASSRLS (el de Neon): no vería ninguna fila y el disparador de pisos frenaría. Se suelta la fuerza
-- solo acá y se restituye en la misma transacción.
ALTER TABLE version_de_rol NO FORCE ROW LEVEL SECURITY;
ALTER TABLE piso_de_plataforma NO FORCE ROW LEVEL SECURITY;

INSERT INTO version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en)
SELECT v.empresa_id, v.rol_id, v.numero + 1,
       (SELECT array_agg(a ORDER BY a COLLATE "C") FROM unnest(v.acciones || 'cortesias.dar'::text) AS a),
       v.creado_por, now()
  FROM (SELECT DISTINCT ON (empresa_id, rol_id) empresa_id, rol_id, numero, acciones, creado_por
          FROM version_de_rol ORDER BY empresa_id, rol_id, numero DESC) AS v
 WHERE 'cuentas.agregar_linea' = ANY (v.acciones) AND NOT ('cortesias.dar' = ANY (v.acciones));

ALTER TABLE piso_de_plataforma FORCE ROW LEVEL SECURITY;
ALTER TABLE version_de_rol FORCE ROW LEVEL SECURITY;
