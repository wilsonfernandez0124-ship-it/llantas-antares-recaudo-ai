"use client";

import React, { useState, useMemo } from "react";
import { predecirRecaudo } from "../lib/modelo_antares";

const METRICAS_MODELO = {
  algoritmo: "Gradient Boosting Classifier (scikit-learn)",
  accuracy: 86.75,
  rocAuc: 0.8153,
  mae: 16.8, // <-- Reemplaza este valor con el % exacto que te arroje Colab
  matrizConfusion: {
    vn: 827,
    fp: 45,
    fn: 89,
    vp: 50,
  },
  importanciaVariables: [
    { nombre: "VALOR_RM (Valor Factura)", peso: 59.25, desc: "Monto total de la remisión o venta" },
    { nombre: "PCT_ABONO_DIA_1 (% Abono Inicial)", peso: 19.63, desc: "Proporción pagada el mismo día" },
    { nombre: "ABONO_DIA_1 (Monto Abonado)", peso: 11.17, desc: "Valor en pesos recaudado el día 1" },
    { nombre: "COMPRAS_PREVIAS (Historial)", peso: 9.95, desc: "Frecuencia histórica del cliente" },
  ],
};

function formatoCOP(valor) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(valor || 0);
}

export default function HomePage() {
  const [tabActiva, setTabActiva] = useState("simulador");
  const [valorRm, setValorRm] = useState(3200000);
  const [abonoDia1, setAbonoDia1] = useState(0);
  const [comprasPrevias, setComprasPrevias] = useState(5);
  const [verDetalles, setVerDetalles] = useState(true);
  const [resultadosLote, setResultadosLote] = useState([]);
  const [errorCsv, setErrorCsv] = useState("");

  const evaluacion = useMemo(() => {
    const vRm = Math.max(0, Number(valorRm) || 0);
    const abono = Math.min(vRm, Math.max(0, Number(abonoDia1) || 0));
    const compras = Math.max(0, Math.floor(Number(comprasPrevias) || 0));
    const pctAbono = vRm > 0 ? abono / vRm : 0;

    let pred = { clase: 0, probabilidadLento: 0, probabilidadNormal: 1 };
    if (typeof predecirRecaudo === "function") {
      const res = predecirRecaudo(vRm, abono, pctAbono, compras);
      if (res && typeof res.probabilidadLento === "number" && !Number.isNaN(res.probabilidadLento)) {
        pred = res;
      }
    }

    const probPct = pred.probabilidadLento * 100;
    const limiteInferior = Math.max(0, probPct - METRICAS_MODELO.mae);
    const limiteSuperior = Math.min(100, probPct + METRICAS_MODELO.mae);

    let nivelRiesgo = "BAJO";
    let recomendacion =
      "Cliente con comportamiento saludable. Aprobar condiciones estándar de crédito y seguimiento preventivo habitual.";

    if (probPct >= 50) {
      nivelRiesgo = "ALTO";
      recomendacion =
        "Alta probabilidad de recaudo lento. Solicitar abono inicial superior al 40 %, validar cupo de cartera y activar recordatorio de cobro 5 días antes del vencimiento.";
    } else if (probPct >= 25) {
      nivelRiesgo = "MODERADO";
      recomendacion =
        "Riesgo intermedio. Confirmar fecha compromiso de pago con el cliente y realizar seguimiento telefónico en la primera semana.";
    }

    return {
      vRm,
      abono,
      compras,
      pctAbono,
      clase: pred.clase,
      probabilidadLento: pred.probabilidadLento,
      probPct,
      limiteInferior,
      limiteSuperior,
      nivelRiesgo,
      recomendacion,
    };
  }, [valorRm, abonoDia1, comprasPrevias]);

  const manejarSubidaCsv = (e) => {
    setErrorCsv("");
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const texto = String(event.target?.result || "");
        const lineas = texto
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        if (lineas.length < 2) {
          setErrorCsv("El archivo CSV está vacío o no contiene filas de datos.");
          return;
        }

        const separador = lineas[0].includes(";") ? ";" : ",";
        const headers = lineas[0].split(separador).map((h) => h.trim().toUpperCase());

        const idxValor = headers.indexOf("VALOR_RM");
        const idxAbono = headers.indexOf("ABONO_DIA_1");
        const idxCompras = headers.indexOf("COMPRAS_PREVIAS");
        const idxCliente = headers.indexOf("CLIENTE");

        if (idxValor === -1 || idxAbono === -1 || idxCompras === -1) {
          setErrorCsv(
            "El CSV debe contener las columnas: VALOR_RM, ABONO_DIA_1 y COMPRAS_PREVIAS."
          );
          return;
        }

        const filasProcesadas = lineas.slice(1).map((linea, i) => {
          const cols = linea.split(separador).map((c) => c.trim());
          const vRm = parseFloat(cols[idxValor]) || 0;
          const abono = parseFloat(cols[idxAbono]) || 0;
          const compras = parseInt(cols[idxCompras], 10) || 0;
          const pct = vRm > 0 ? abono / vRm : 0;
          const res =
            typeof predecirRecaudo === "function"
              ? predecirRecaudo(vRm, abono, pct, compras)
              : { clase: 0, probabilidadLento: 0 };

          return {
            id: idxCliente !== -1 && cols[idxCliente] ? cols[idxCliente] : `Registro #${i + 1}`,
            VALOR_RM: vRm,
            ABONO_DIA_1: abono,
            PCT_ABONO_DIA_1: pct,
            COMPRAS_PREVIAS: compras,
            SALDO_PENDIENTE: Math.max(0, vRm - abono),
            PROB_LENTO: res.probabilidadLento || 0,
            PREDICCION: res.clase === 1 ? "RECAUDO_LENTO" : "RECAUDO_NORMAL",
          };
        });

        setResultadosLote(filasProcesadas);
      } catch {
        setErrorCsv("No se pudo leer el archivo. Verifica que sea un CSV válido.");
      }
    };
    reader.readAsText(file);
  };

  const descargarCsvResultados = () => {
    if (!resultadosLote.length) return;
    const encabezado =
      "CLIENTE,VALOR_RM,ABONO_DIA_1,PCT_ABONO_DIA_1,COMPRAS_PREVIAS,SALDO_PENDIENTE,PROBABILIDAD_LENTO_PCT,PREDICCION\n";
    const cuerpo = resultadosLote
      .map(
        (r) =>
          `${r.id},${r.VALOR_RM},${r.ABONO_DIA_1},${(r.PCT_ABONO_DIA_1 * 100).toFixed(2)}%,${
            r.COMPRAS_PREVIAS
          },${r.SALDO_PENDIENTE},${(r.PROB_LENTO * 100).toFixed(2)}%,${r.PREDICCION}`
      )
      .join("\n");

    const blob = new Blob([encabezado + cuerpo], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "prediccion_cartera_llantas_antares.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const descargarPlantillaCsv = () => {
    const ejemplo =
      "CLIENTE,VALOR_RM,ABONO_DIA_1,COMPRAS_PREVIAS\nTransportes Valle S.A.S,4200000,0,1\nComercializadora del Sur,1080000,1080000,8\nLogistica Cali Ltda,2650000,300000,0\n";
    const blob = new Blob([ejemplo], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "plantilla_cartera_antares.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resumenLote = useMemo(() => {
    const total = resultadosLote.length;
    const lentos = resultadosLote.filter((r) => r.PREDICCION === "RECAUDO_LENTO");
    const saldoRiesgo = lentos.reduce((acc, r) => acc + r.SALDO_PENDIENTE, 0);
    return { total, cantLentos: lentos.length, saldoRiesgo };
  }, [resultadosLote]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-amber-400 text-xs font-semibold uppercase tracking-wider">
              Analítica Predictiva de Cartera
            </p>
            <h1 className="text-xl sm:text-2xl font-bold mt-1">
              Llantas Antares — Predictor de Recaudo Lento
            </h1>
          </div>
          <div className="flex items-center gap-3 bg-slate-800/80 px-3.5 py-2 rounded-lg border border-slate-700 text-xs">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
            <div>
              <p className="font-semibold text-slate-200">Gradient Boosting Activo</p>
              <p className="text-slate-400">
                Accuracy: {METRICAS_MODELO.accuracy}% · AUC: {METRICAS_MODELO.rocAuc} · MAE: ±
                {METRICAS_MODELO.mae}%
              </p>
            </div>
          </div>
        </div>

        <nav className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTabActiva("simulador")}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "simulador"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            Simulador Individual
          </button>
          <button
            type="button"
            onClick={() => setTabActiva("lote")}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "lote"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            Evaluación Masiva (CSV)
          </button>
          <button
            type="button"
            onClick={() => setTabActiva("metricas")}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "metricas"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            Métricas del Modelo
          </button>
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {tabActiva === "simulador" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-1">
                Parámetros de la Operación
              </h2>
              <p className="text-sm text-slate-500 mb-6">
                Ingresa los datos de la remisión para evaluar el riesgo de mora antes de despachar.
              </p>

              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Valor de la Remisión / Factura (VALOR_RM)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50000"
                    value={valorRm}
                    onChange={(e) => setValorRm(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <p className="text-xs text-slate-500 mt-1">{formatoCOP(evaluacion.vRm)}</p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Abono Inicial Día 1 (ABONO_DIA_1)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={evaluacion.vRm}
                    step="50000"
                    value={abonoDia1}
                    onChange={(e) => setAbonoDia1(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-1">
                    <span>{formatoCOP(evaluacion.abono)}</span>
                    <span className="font-semibold text-slate-700">
                      % Abono Día 1: {(evaluacion.pctAbono * 100).toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Compras Previas del Cliente (COMPRAS_PREVIAS)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={comprasPrevias}
                    onChange={(e) => setComprasPrevias(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    {evaluacion.compras === 0
                      ? "Cliente nuevo sin historial previo"
                      : `${evaluacion.compras} compras registradas anteriormente`}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                    Escenarios de prueba rápida
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setValorRm(3200000);
                        setAbonoDia1(0);
                        setComprasPrevias(5);
                      }}
                      className="text-xs px-3 py-1.5 rounded-md bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium"
                    >
                      Riesgo Alto (Sin abono)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setValorRm(1080000);
                        setAbonoDia1(1080000);
                        setComprasPrevias(5);
                      }}
                      className="text-xs px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-medium"
                    >
                      Pago Contado
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setValorRm(1950000);
                        setAbonoDia1(600000);
                        setComprasPrevias(12);
                      }}
                      className="text-xs px-3 py-1.5 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium"
                    >
                      Cliente Recurrente
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="lg:col-span-7 flex flex-col gap-5">
              {/* Tarjeta Principal con Predicción Central, Límite Inferior y Límite Superior */}
              <div
                className={`rounded-xl border p-6 shadow-sm ${
                  evaluacion.clase === 1
                    ? "bg-rose-50/70 border-rose-200"
                    : "bg-emerald-50/70 border-emerald-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <span
                    className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase ${
                      evaluacion.clase === 1
                        ? "bg-rose-600 text-white"
                        : "bg-emerald-600 text-white"
                    }`}
                  >
                    {evaluacion.clase === 1 ? "Alerta: Recaudo Lento" : "Recaudo Normal"}
                  </span>
                  <span className="text-xs font-medium text-slate-600">
                    Nivel de Riesgo: <strong>{evaluacion.nivelRiesgo}</strong> · Saldo:{" "}
                    <strong>{formatoCOP(evaluacion.vRm - evaluacion.abono)}</strong>
                  </span>
                </div>

                {/* Bloque de 3 indicadores: Límite Inferior | Predicción Central | Límite Superior */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                  <div className="bg-white/90 rounded-xl border border-slate-200/90 p-4 text-center">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Límite Inferior
                    </p>
                    <p className="text-2xl font-extrabold text-slate-800 mt-1">
                      {evaluacion.limiteInferior.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Central − MAE ({METRICAS_MODELO.mae}%)
                    </p>
                  </div>

                  <div className="bg-white rounded-xl border-2 border-slate-900 p-4 text-center shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
                      Predicción Central
                    </p>
                    <p className="text-3xl font-extrabold text-slate-900 mt-1">
                      {evaluacion.probPct.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Estimación base del modelo</p>
                  </div>

                  <div className="bg-white/90 rounded-xl border border-slate-200/90 p-4 text-center">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Límite Superior
                    </p>
                    <p className="text-2xl font-extrabold text-slate-800 mt-1">
                      {evaluacion.limiteSuperior.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Central + MAE ({METRICAS_MODELO.mae}%)
                    </p>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1.5">
                    <span>0% (Normal)</span>
                    <span>Umbral de decisión: 50%</span>
                    <span>100% (Lento)</span>
                  </div>
                  <div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        evaluacion.probPct >= 50
                          ? "bg-rose-600"
                          : evaluacion.probPct >= 25
                          ? "bg-amber-500"
                          : "bg-emerald-600"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, evaluacion.probPct))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Desplegable: Detalles Técnicos con el desglose explícito */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setVerDetalles(!verDetalles)}
                  className="w-full px-6 py-3.5 flex items-center justify-between text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <span>{verDetalles ? "⌄" : "›"} Ver detalles técnicos del cálculo</span>
                  <span className="text-xs font-normal text-slate-400">
                    Margen de Error (MAE): ±{METRICAS_MODELO.mae}%
                  </span>
                </button>

                {verDetalles && (
                  <div className="px-6 pb-5 pt-3 border-t border-slate-100 space-y-2 text-sm text-slate-700">
                    <p>
                      <strong>Predicción Central:</strong> {evaluacion.probPct.toFixed(2)}% (Score
                      exacto: {evaluacion.probabilidadLento.toFixed(4)})
                    </p>
                    <p>
                      <strong>Límite Inferior:</strong> {evaluacion.limiteInferior.toFixed(2)}%{" "}
                      <span className="text-xs text-slate-400">
                        (Predicción Central − MAE)
                      </span>
                    </p>
                    <p>
                      <strong>Límite Superior:</strong> {evaluacion.limiteSuperior.toFixed(2)}%{" "}
                      <span className="text-xs text-slate-400">
                        (Predicción Central + MAE)
                      </span>
                    </p>
                    <p>
                      <strong>Margen de Error (MAE):</strong> ±{METRICAS_MODELO.mae.toFixed(2)}%
                    </p>
                    <p>
                      <strong>Perfil de Operación:</strong> RM {formatoCOP(evaluacion.vRm)} | Abono
                      Día 1: {(evaluacion.pctAbono * 100).toFixed(1)}% | Compras Previas:{" "}
                      {evaluacion.compras}
                    </p>
                  </div>
                )}
              </div>

              {/* Acción Sugerida */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                <h4 className="text-base text-slate-900 font-bold mb-2">
                  Acción Sugerida para Cartera y Crédito
                </h4>
                <p className="text-sm text-slate-700 leading-relaxed">{evaluacion.recomendacion}</p>
              </div>
            </section>
          </div>
        )}

        {tabActiva === "lote" && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Predicción Masiva de Cartera (Archivo CSV)
                  </h2>
                  <p className="text-sm text-slate-500">
                    Sube un archivo CSV con las columnas{" "}
                    <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                      VALOR_RM, ABONO_DIA_1, COMPRAS_PREVIAS
                    </code>{" "}
                    (y opcionalmente <code className="bg-slate-100 px-1.5 py-0.5 rounded">CLIENTE</code>).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={descargarPlantillaCsv}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Descargar Plantilla CSV
                </button>
              </div>

              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-8 cursor-pointer hover:border-slate-500 hover:bg-slate-50/60 transition">
                <span className="text-sm font-semibold text-slate-800">
                  Haz clic para seleccionar tu archivo .CSV
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Evaluado instantáneamente por el modelo Gradient Boosting
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={manejarSubidaCsv}
                  className="hidden"
                />
              </label>

              {errorCsv && (
                <div className="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {errorCsv}
                </div>
              )}
            </div>

            {resultadosLote.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                      <p className="text-xs text-slate-500">Registros Evaluados</p>
                      <p className="text-xl font-bold text-slate-900">{resumenLote.total}</p>
                    </div>
                    <div className="bg-rose-50 p-4 rounded-lg border border-rose-200">
                      <p className="text-xs text-rose-600">Alertas Recaudo Lento</p>
                      <p className="text-xl font-bold text-rose-700">
                        {resumenLote.cantLentos} (
                        {((resumenLote.cantLentos / resumenLote.total) * 100).toFixed(1)}%)
                      </p>
                    </div>
                    <div className="bg-amber-50 p-4 rounded-lg border border-amber-200">
                      <p className="text-xs text-amber-700">Saldo en Riesgo de Mora</p>
                      <p className="text-xl font-bold text-amber-800">
                        {formatoCOP(resumenLote.saldoRiesgo)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={descargarCsvResultados}
                    className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    Exportar Resultados
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600 bg-slate-50">
                        <th className="py-3 px-3 font-semibold">Cliente / ID</th>
                        <th className="py-3 px-3 font-semibold">Valor RM</th>
                        <th className="py-3 px-3 font-semibold">Abono Día 1</th>
                        <th className="py-3 px-3 font-semibold">% Abono</th>
                        <th className="py-3 px-3 font-semibold">Compras</th>
                        <th className="py-3 px-3 font-semibold">Prob. Lento</th>
                        <th className="py-3 px-3 font-semibold">Clasificación</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultadosLote.map((fila, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-medium text-slate-900">{fila.id}</td>
                          <td className="py-2.5 px-3">{formatoCOP(fila.VALOR_RM)}</td>
                          <td className="py-2.5 px-3">{formatoCOP(fila.ABONO_DIA_1)}</td>
                          <td className="py-2.5 px-3">
                            {(fila.PCT_ABONO_DIA_1 * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3">{fila.COMPRAS_PREVIAS}</td>
                          <td className="py-2.5 px-3 font-semibold">
                            {(fila.PROB_LENTO * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                fila.PREDICCION === "RECAUDO_LENTO"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {fila.PREDICCION}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {tabActiva === "metricas" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">Modelo Ganador</p>
                <p className="text-lg font-bold text-slate-900 mt-1">
                  {METRICAS_MODELO.algoritmo}
                </p>
                <p className="text-xs text-slate-500 mt-1">100 árboles · random_state=42</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Exactitud (Accuracy)
                </p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {METRICAS_MODELO.accuracy}%
                </p>
                <p className="text-xs text-slate-500 mt-1">Conjunto de prueba (n = 1,011)</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Área Bajo la Curva (ROC-AUC)
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {METRICAS_MODELO.rocAuc}
                </p>
                <p className="text-xs text-slate-500 mt-1">Capacidad de discriminación</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Error Absoluto Medio (MAE)
                </p>
                <p className="text-2xl font-extrabold text-amber-600 mt-1">
                  ±{METRICAS_MODELO.mae}%
                </p>
                <p className="text-xs text-slate-500 mt-1">Margen de calibración probabilística</p>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                Importancia de Variables (Feature Importance)
              </h3>
              <p className="text-sm text-slate-500 mb-6">
                Peso relativo de cada variable en las decisiones del modelo Gradient Boosting.
              </p>

              <div className="space-y-5">
                {METRICAS_MODELO.importanciaVariables.map((item) => (
                  <div key={item.nombre}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-semibold text-slate-800">{item.nombre}</span>
                      <span className="font-bold text-slate-900">{item.peso}%</span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-900 rounded-full"
                        style={{ width: `${item.peso}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 mb-1">
                  Matriz de Confusión (Test)
                </h3>
                <p className="text-sm text-slate-500 mb-5">
                  Distribución de aciertos y errores sobre 1,011 remisiones evaluadas.
                </p>

                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                    <p className="text-xs font-semibold text-emerald-700 uppercase">
                      Verdaderos Negativos
                    </p>
                    <p className="text-2xl font-extrabold text-emerald-900 mt-1">
                      {METRICAS_MODELO.matrizConfusion.vn}
                    </p>
                    <p className="text-xs text-emerald-700 mt-1">Normal → Normal</p>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                    <p className="text-xs font-semibold text-amber-700 uppercase">
                      Falsos Positivos
                    </p>
                    <p className="text-2xl font-extrabold text-amber-900 mt-1">
                      {METRICAS_MODELO.matrizConfusion.fp}
                    </p>
                    <p className="text-xs text-amber-700 mt-1">Normal → Lento</p>
                  </div>

                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                    <p className="text-xs font-semibold text-rose-700 uppercase">
                      Falsos Negativos
                    </p>
                    <p className="text-2xl font-extrabold text-rose-900 mt-1">
                      {METRICAS_MODELO.matrizConfusion.fn}
                    </p>
                    <p className="text-xs text-rose-700 mt-1">Lento → Normal</p>
                  </div>

                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                    <p className="text-xs font-semibold text-blue-700 uppercase">
                      Verdaderos Positivos
                    </p>
                    <p className="text-2xl font-extrabold text-blue-900 mt-1">
                      {METRICAS_MODELO.matrizConfusion.vp}
                    </p>
                    <p className="text-xs text-blue-700 mt-1">Lento → Lento</p>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
                Modelo GradientBoostingClassifier entrenado en Python (scikit-learn) y
                serializado con precisión numérica de 1.37e-09.
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        Llantas Antares · Sistema de Apoyo a la Decisión en Gestión de Cartera (Machine Learning)
      </footer>
    </div>
  );
}