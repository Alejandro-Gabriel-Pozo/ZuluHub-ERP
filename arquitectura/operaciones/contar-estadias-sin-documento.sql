-- DEC-RES-114: antes de migrar HDN, cuántas estadías abiertas quedarían sin poder cargar consumos por el documento del cliente. SOLO LECTURA, devuelve ÚNICAMENTE cantidades.
-- NO se corre en producción: solo sobre la copia restaurada de un respaldo del cliente. Escrita para el esquema 0211 (todavía no existen las cuentas de 0214 ni los consumos).
-- `row_security = off` hace que, si el rol que la corre no evade RLS, la consulta FALLE en vez de devolver un cero falso.
BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;

-- 1. Abiertas con cliente vinculado que no tiene documento (se arregla cargándole el documento).
SELECT count(*) AS abiertas_con_cliente_sin_documento
  FROM public.estadia e
  JOIN public.parte p ON p.id = e.parte_id AND p.empresa_id = e.empresa_id
 WHERE e.estado IN ('CONFIRMADA', 'EN_CASA') AND p.documento_numero IS NULL;

-- 2. Abiertas todavía sin cliente vinculado (tampoco pueden cargar: se arregla vinculando un cliente con documento).
SELECT count(*) AS abiertas_sin_cliente
  FROM public.estadia e
 WHERE e.estado IN ('CONFIRMADA', 'EN_CASA') AND e.parte_id IS NULL;

ROLLBACK;
