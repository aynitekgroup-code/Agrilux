import React, { useMemo, useState } from 'react';

export default function ZonarConduccionSumarizada() {
  const [mes, setMes] = useState(() => {
    const hoy = new Date();
    return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
  });
  const dias = useMemo(() => {
    if (!/^\d{4}-\d{2}$/.test(mes)) return [];
    const [anio, numeroMes] = mes.split('-').map(Number);
    if (numeroMes < 1 || numeroMes > 12) return [];
    return Array.from({ length: new Date(Date.UTC(anio, numeroMes, 0)).getUTCDate() }, (_, i) => i + 1);
  }, [mes]);

  return (
    <section className="rounded-xl border border-emerald-100 bg-white p-4 space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">Reporte de Conducción Sumarizado</h2>
        <p className="text-sm text-slate-500">Formato de referencia Zonar · kilómetros, horas y odómetro por unidad y día.</p>
      </div>
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Vista de interfaz únicamente: no está conectada a los datos del reporte. No utilizar para pedidos de combustible.
      </p>
      <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
        Mes de referencia
        <input type="month" value={mes} onChange={(e) => setMes(e.target.value)}
          className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-700" />
      </label>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="min-w-full border-collapse text-xs text-slate-700">
          <thead>
            <tr className="bg-forest text-white">
              <th scope="col" rowSpan={2} className="sticky left-0 z-10 min-w-36 bg-forest px-3 py-2 text-left">Unidad</th>
              {dias.map((dia) => <th scope="colgroup" colSpan={3} key={dia} className="border-l border-white/20 px-3 py-2 text-center">Día {dia}</th>)}
            </tr>
            <tr className="bg-emerald-50">
              {dias.flatMap((dia) => ['Kms.', 'Horas', 'Odómetro'].map((titulo) => (
                <th scope="col" key={`${dia}-${titulo}`} className="min-w-20 border-l border-emerald-100 px-3 py-2 text-center">{titulo}</th>
              )))}
            </tr>
          </thead>
          <tbody>
            <tr><td colSpan={1 + dias.length * 3} className="px-4 py-8 text-center text-sm text-slate-500">Sin datos disponibles. La conexión con el reporte de Zonar está pendiente.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
