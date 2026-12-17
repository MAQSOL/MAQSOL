-- Carga del inventario físico INDECO Cancún del 15 de diciembre de 2026 (70 números de parte, 163 piezas).
-- Se pega en Supabase → SQL Editor → Run. Se puede correr más de una vez: no repite piezas
-- (si un N. de parte ya está en el inventario de Cancún, lo deja como está).
do $carga$
declare
  inv text;
  n int;
  base int;
  agregadas int;
begin
  select count(*), min(id) into n, inv from public.indeco_inventarios
   where translate(lower(data->>'nombre'), 'ú', 'u') like '%cancun%';
  if n = 0 then raise exception 'No encontré el inventario de Cancún. Créalo primero en el portal INDECO.'; end if;
  if n > 1 then raise exception 'Hay % inventarios que se llaman Cancún; deja solo uno.', n; end if;

  select coalesce(max(nullif(regexp_replace(data->>'pz', '[^0-9]', '', 'g'), '')::int), 0) into base
    from public.indeco_articulos where data->>'inventarioId' = inv;

  with lista(orden, parte, descripcion, cantidad) as (values
    ( 1, 'RHP01000', 'MARTILLO HIDRAULICO REACONDICIONADO CON PICA TS2309010 SERIE 07 2 26101', '1'),
    ( 2, 'MBCS580ND', 'PLACA DE MONTAJE RETROEXCAVADORA 580 CASE', '1'),
    ( 3, 'MBJD0310JC', 'PLACA DE MONTAJE RETROEXCAVADORA 310E,G y J', '1'),
    ( 4, 'MBNH0B90B', 'PLACA DE MONTAJE RETROEXCAVADORA CASE', '1'),
    ( 5, 'MRETRO240', 'MANGUERA 3/4 2 MALLAS X 2.40 CON HEMBRAS JIC', '2'),
    ( 6, 'MRETRO220', 'MANGUERA 3/4 2 MALLAS X 2.20 CON HEMBRAS JIC', '2'),
    ( 7, 'MEXCAVA230', 'MANGUERA 1 1/4" 2.30 MTS CON HEMBRAS JIC', '2'),
    ( 8, 'MEXCAVA231', 'MANGUERA A.P. 1" X 2.30 MTS CON HEMBRAS JIC', '1'),
    ( 9, '490000C', 'CARTUCHO DE GRASA', '20'),
    (10, '490000P', 'CUBETA DE GRASA SUPREME 1000', '1'),
    (11, 'TS2309010', 'CHISSEL HP1000FS', '1'),
    (12, 'TS2709010', 'CHISSEL HP3000FS', '1'),
    (13, '2301537', 'INSERT BUSH BRONZE HP1000', '2'),
    (14, '2301540', 'CIRCLIP HP1000', '2'),
    (15, '330121', 'ELASTIC PIN HP1000', '2'),
    (16, '0701081', 'RETAINING AXLE HP1000', '2'),
    (17, '100173', 'O-RING HP1000', '4'),
    (18, '2001080', 'RETAINING AXLE', '2'),
    (19, '2001090', 'LOCK BOLT', '2'),
    (20, '8501110', 'SPRING', '6'),
    (21, '2701201', 'NYLON PLUG', '2'),
    (22, '100381', 'ORING', '2'),
    (23, '2201537', 'INSERT BUSH BRONZE', '1'),
    (24, '2201541', 'CIRCLIP', '2'),
    (25, 'P0450M04060', 'PERNO PARA CAT', '1'),
    (26, '295221/HW99756', 'RONDANAS', '2'),
    (27, '335011N', 'CHAVETAS', '2'),
    (28, '0101080', 'RETAINING AXLE', '2'),
    (29, '0401540', 'CIRCLIP', '1'),
    (30, '100122', 'ORING', '4'),
    (31, '100162', 'O-RING +2', '2'),
    (32, 'TS4009010', 'CHISSEL HP7500FS', '1'),
    (33, '4001540', 'CIRCLIP', '1'),
    (34, '4001537', 'INSERT BUSHING BRONZE', '1'),
    (35, '3501080', 'RETAINING AXLE', '2'),
    (36, '3501090', 'LOCK BOLT', '2'),
    (37, '330011', 'ELASTIC PIN', '2'),
    (38, '100121', 'O-RING', '2'),
    (39, '4008000A', 'SEAL KIT', '1'),
    (40, '3505030P', 'DIAPHRAGM', '1'),
    (41, '0601540', 'CIRCLIP', '1'),
    (42, '0601537', 'INSERT BUSHING BRONZE', '1'),
    (43, '0601080', 'RETAINING AXLE', '4'),
    (44, '2701142', 'LOCK BOLT', '2'),
    (45, '330081', 'ELASTIC PIN', '2'),
    (46, '0801150', 'SPRING', '2'),
    (47, '0608000A', 'SEAL KIT', '1'),
    (48, 'TS0209011', 'PICA CHISEL MARTILLO HP350FS', '1'),
    (49, '360021', 'ADJUSMENT SHIM', '10'),
    (50, '270011', 'GREASE NIPPLE', '5'),
    (51, '100171', 'O-RING', '1'),
    (52, '0703150', 'SIDE BOLT LOCK HP1000', '4'),
    (53, '0703160', 'RUBBER STOP HP1000', '4'),
    (54, '100112', 'O-RING', '1'),
    (55, '0708001', 'SEAL KIT HP1000FS', '1'),
    (56, '100062', '0-RING (PUERTO HP1000FS)', '4'),
    (57, 'TS2509010', 'CHISSEL CROSS CUT HP4000FS', '1'),
    (58, '2501520A', 'PORTA BUJE HP4000FS', '1'),
    (59, '2501537', 'BUJE DE BRONCE HP4000FS', '1'),
    (60, '330202', 'ELECTIC PIN HP4000FS', '1'),
    (61, '0501140A', 'SIDE BOLT HP1000', '3'),
    (62, '0501130', 'NUT HP1000', '3'),
    (63, '280021', 'HELICOIL INSERT M24X2X36 HP1000', '2'),
    (64, '1204030', 'DIAPHRAGMA', '1'),
    (65, '120021', 'SEAL RING', '5'),
    (66, '100222', 'O-RING', '2'),
    (67, '350011', 'SEGURO OMEGA', '2'),
    (68, '2707192', 'WASHER', '1'),
    (69, '120011', 'SEAL RING', '5'),
    (70, '200011', 'CAP', '1')
  ), nuevas as (
    select l.*, row_number() over (order by l.orden) as fila from lista l
     where not exists (select 1 from public.indeco_articulos a
                        where a.data->>'inventarioId' = inv and upper(trim(a.data->>'numParte')) = upper(l.parte))
  )
  insert into public.indeco_articulos (id, data, updated_at)
  select 'A' || encode(extensions.gen_random_bytes(8), 'hex'),
         jsonb_build_object(
           'pz', (base + fila)::text, 'cantidad', cantidad, 'numParte', parte, 'descripcion', descripcion,
           'usoEn', '', 'ubicacion', '', 'inventarioId', inv,
           'qrToken', encode(extensions.gen_random_bytes(12), 'hex'),
           'fotos', 0, 'miniatura', '', 'movimientos', '[]'::jsonb,
           'creadoEn', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'origen', 'Inventario físico 15/12/2026'),
         now()
    from nuevas;
  get diagnostics agregadas = row_count;
  raise notice 'Listo: % piezas nuevas en el inventario de Cancún (% ya estaban).', agregadas, 70 - agregadas;
end
$carga$;

-- para revisar: cuántas quedaron
select count(*) as numeros_de_parte, sum((data->>'cantidad')::numeric) as piezas
  from public.indeco_articulos a
 where a.data->>'inventarioId' in (select id from public.indeco_inventarios where translate(lower(data->>'nombre'), 'ú', 'u') like '%cancun%');
