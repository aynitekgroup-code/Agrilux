// Direcciones de Hunter llegan con entidades HTML del proveedor: «Pucalá»
// viaja como «Pucal&aacute;» y, sin descodificar, cualquier reporte (en pantalla,
// en Excel o en la imagen compartida) muestra el código crudo y parece roto.
//
// Se decodifica en UN solo pase, igual que un navegador: «&amp;aacute;» se
// convierte en «&aacute;» y ahí termina, sin descodificar dos veces. Las
// entidades numéricas (&#225; / &#xE1;) también se interpretan.
//
// Es un módulo puro sin DOM para que funcione igual en Node (pruebas y
// agentes), en Deno (Edge Functions) y en el navegador.

/** Entidades con nombre del juego Latin-1 de HTML 4, más las básicas XML. */
const TABLA = 'nbsp= |iexcl=¡|cent=¢|pound=£|curren=¤|yen=¥|brvbar=¦|sect=§'
  + '|uml=¨|copy=©|ordf=ª|laquo=«|not=¬|shy=|reg=®|macr=¯|deg=°|plusmn=±'
  + '|sup2=²|sup3=³|acute=´|micro=µ|para=¶|middot=·|cedil=¸|sup1=¹|ordm=º'
  + '|raquo=»|frac14=¼|frac12=½|frac34=¾|iquest=¿|Agrave=À|Aacute=Á|Acirc=Â'
  + '|Atilde=Ã|Auml=Ä|Aring=Å|AElig=Æ|Ccedil=Ç|Egrave=È|Eacute=É|Ecirc=Ê'
  + '|Euml=Ë|Igrave=Ì|Iacute=Í|Icirc=Î|Iuml=Ï|ETH=Ð|Ntilde=Ñ|Ograve=Ò'
  + '|Oacute=Ó|Ocirc=Ô|Otilde=Õ|Ouml=Ö|times=×|Oslash=Ø|Ugrave=Ù|Uacute=Ú'
  + '|Ucirc=Û|Uuml=Ü|Yacute=Ý|THORN=Þ|szlig=ß|agrave=à|aacute=á|acirc=â'
  + '|atilde=ã|auml=ä|aring=å|aelig=æ|ccedil=ç|egrave=è|eacute=é|ecirc=ê'
  + '|euml=ë|igrave=ì|iacute=í|icirc=î|iuml=ï|eth=ð|ntilde=ñ|ograve=ò'
  + '|oacute=ó|ocirc=ô|otilde=õ|ouml=ö|divide=÷|oslash=ø|ugrave=ù|uacute=ú'
  + '|ucirc=û|uuml=ü|yacute=ý|thorn=þ|yuml=ÿ|amp=&|lt=<|gt=>|quot="|apos=\'';

const ENTIDADES = Object.fromEntries(TABLA.split('|').map((par) => {
  const i = par.indexOf('=');
  return [par.slice(0, i), par.slice(i + 1)];
}));

const PATRON = /&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{0,31});/g;

function reemplazo(match, cuerpo) {
  if (cuerpo[0] === '#') {
    const hexadecimal = cuerpo[1] === 'x' || cuerpo[1] === 'X';
    const codigo = Number.parseInt(hexadecimal ? cuerpo.slice(2) : cuerpo.slice(1), hexadecimal ? 16 : 10);
    if (!Number.isInteger(codigo) || codigo <= 0 || codigo > 0x10ffff) return match;
    try { return String.fromCodePoint(codigo); } catch { return match; }
  }
  // Los nombres de entidad distinguen mayúsculas: «Aacute» ≠ «aacute».
  return Object.prototype.hasOwnProperty.call(ENTIDADES, cuerpo) ? ENTIDADES[cuerpo] : match;
}

/**
 * Descodifica las entidades HTML de un texto de Hunter. Conserva null/undefined
 * tal cual y deja intacto todo lo que no sea una entidad reconocida.
 * @param {unknown} texto
 * @returns {string|null|undefined}
 */
export function descodificarHtml(texto) {
  if (texto == null) return texto;
  const t = String(texto);
  if (!t.includes('&')) return t;
  return t.replace(PATRON, reemplazo);
}
