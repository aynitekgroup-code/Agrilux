-- Hunter entrega las direcciones con entidades HTML: «Pucalá» llega como
-- «Pucal&aacute;» y, guardada así, todos los reportes (pantalla, Excel e imagen
-- compartida) muestran el código crudo. Medido en producción: 39.602 de 90.004
-- posiciones y 38 de las del estado vivo traían entidades, en 10 variantes.
--
-- Este script:
--   1) crea public.agrilux_descodifica_html;
--   2) limpia lo que ya está guardado;
--   3) instala un trigger BEFORE INSERT OR UPDATE en las dos tablas de
--      escritura Hunter, para que todo origen (RPC del agente, Edge Function o
--      carga manual) guarde la dirección sin entidades. No hace falta
--      redesplegar ninguna función.
--
-- El orden de la descodificación reproduce el de un solo pase de navegador,
-- igual que agentes/hunter/texto.mjs: primero las entidades nombradas («amp»
-- al final), luego las numéricas y «amp» al final. Así «&amp;aacute;» queda en
-- «&amp;aacute;» literal y no se descodifica dos veces.
--
-- Repetible en SQL Editor. Requiere ser dueño de las tablas.
begin;

create or replace function public.agrilux_descodifica_html(p_texto text)
returns text
language plpgsql
immutable
set search_path = pg_catalog, public, pg_temp
as $fn$
declare
  t text := p_texto;
  entidad record;
  coincidencia text[];
  tope integer := 0;
begin
  if t is null or position('&' in t) = 0 then
    return t;
  end if;

  -- 1) Entidades con nombre, salvo «amp» (que se resuelve al final).
  for entidad in
    select split_part(p, '=', 1) as nombre, split_part(p, '=', 2) as letra
    from regexp_split_to_table(
      $tab$iexcl=¡|cent=¢|pound=£|curren=¤|yen=¥|brvbar=¦|sect=§|uml=¨|copy=©|ordf=ª|laquo=«|not=¬|shy=|reg=®|macr=¯|deg=°|plusmn=±|sup2=²|sup3=³|acute=´|micro=µ|para=¶|middot=·|cedil=¸|sup1=¹|ordm=º|raquo=»|frac14=¼|frac12=½|frac34=¾|iquest=¿|Agrave=À|Aacute=Á|Acirc=Â|Atilde=Ã|Auml=Ä|Aring=Å|AElig=Æ|Ccedil=Ç|Egrave=È|Eacute=É|Ecirc=Ê|Euml=Ë|Igrave=Ì|Iacute=Í|Icirc=Î|Iuml=Ï|ETH=Ð|Ntilde=Ñ|Ograve=Ò|Oacute=Ó|Ocirc=Ô|Otilde=Õ|Ouml=Ö|times=×|Oslash=Ø|Ugrave=Ù|Uacute=Ú|Ucirc=Û|Uuml=Ü|Yacute=Ý|THORN=Þ|szlig=ß|agrave=à|aacute=á|acirc=â|atilde=ã|auml=ä|aring=å|aelig=æ|ccedil=ç|egrave=è|eacute=é|ecirc=ê|euml=ë|igrave=ì|iacute=í|icirc=î|iuml=ï|eth=ð|ntilde=ñ|ograve=ò|oacute=ó|ocirc=ô|otilde=õ|ouml=ö|divide=÷|oslash=ø|ugrave=ù|uacute=ú|ucirc=û|uuml=ü|yacute=ý|thorn=þ|yuml=ÿ|lt=<|gt=>|quot="|apos='|nbsp= $tab$,
      '\|') as p
  loop
    t := replace(t, '&' || entidad.nombre || ';', entidad.letra);
  end loop;

  -- 2) Numéricas (&#225;). Un código fuera de rango se deja como está.
  loop
    tope := tope + 1;
    exit when tope > 500;
    coincidencia := regexp_match(t, '&#[0-9]{1,7};');
    exit when coincidencia is null;
    begin
      t := replace(t, coincidencia[1],
        chr(substring(coincidencia[1] from 3 for length(coincidencia[1]) - 3)::integer));
    exception when others then
      exit;
    end;
  end loop;

  -- 3) «amp» al final: «&amp;aacute;» termina en «&aacute;», sin segundo pase.
  return replace(t, '&amp;', '&');
end $fn$;

-- La dirección que entra a las dos tablas Hunter queda limpia siempre.
create or replace function public.agrilux_direccion_limpia()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $trig$
begin
  new.direccion := public.agrilux_descodifica_html(new.direccion);
  return new;
end $trig$;

drop trigger if exists agrotrack_hunter_posiciones_direccion on public.agrotrack_hunter_posiciones;
create trigger agrotrack_hunter_posiciones_direccion
  before insert or update on public.agrotrack_hunter_posiciones
  for each row execute function public.agrilux_direccion_limpia();

drop trigger if exists agrotrack_hunter_estado_vivo_direccion on public.agrotrack_hunter_estado_vivo;
create trigger agrotrack_hunter_estado_vivo_direccion
  before insert or update on public.agrotrack_hunter_estado_vivo
  for each row execute function public.agrilux_direccion_limpia();

-- Limpieza del histórico ya escrito (solo cambia lo que de verdad cambia).
update public.agrotrack_hunter_posiciones
set direccion = public.agrilux_descodifica_html(direccion)
where direccion like '%&%'
  and public.agrilux_descodifica_html(direccion) is distinct from direccion;

update public.agrotrack_hunter_estado_vivo
set direccion = public.agrilux_descodifica_html(direccion)
where direccion like '%&%'
  and public.agrilux_descodifica_html(direccion) is distinct from direccion;

-- Comprobación esperada: 0. Si queda alguno, falta una entidad en la tabla.
--   select count(*) from public.agrotrack_hunter_posiciones
--   where direccion ~ '&(#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);';
--   select count(*) from public.agrotrack_hunter_estado_vivo
--   where direccion ~ '&(#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);';

commit;
