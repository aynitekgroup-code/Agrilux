// Coincidencias sugeridas, nunca selección automática: la transcripción puede
// cambiar letras o números y dos máquinas pueden tener nombres parecidos.
function clave(valor) {
  return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/v/g, 'b');
}

function distanciaUno(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, cambios = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++cambios > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return cambios + (i < a.length || j < b.length ? 1 : 0) <= 1;
}

export function sugerenciasVozUnidades(unidades, consultas) {
  const claves = consultas.map(clave).filter((s) => s.length >= 3 && s.length <= 20);
  if (!claves.length) return [];
  return unidades.filter((u) => [u.placa, u.descripcion, u.modelo].some((campo) => {
    const tokens = String(campo || '').split(/[^\p{L}\p{N}]+/u).map(clave).filter(Boolean);
    const completa = clave(campo);
    return claves.some((q) => [completa, ...tokens, completa.slice(0, q.length)].some((c) => c.length >= 3 && distanciaUno(q, c)));
  })).slice(0, 8);
}
