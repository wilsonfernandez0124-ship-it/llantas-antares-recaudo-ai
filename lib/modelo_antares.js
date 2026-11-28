"use client";

import React, { useState, useMemo } from "react";
import { predecirRecaudo } from "../lib/modelo_antares";
import {
  ShieldAlert,
  CheckCircle2,
  Calculator,
  Upload,
  BarChart3,
  Download,
  TrendingUp,
  AlertTriangle,
  Info,
  FileSpreadsheet,
} from "lucide-react";

const METRICAS_MODELO = {
  algoritmo: "Gradient Boosting Classifier",
  accuracy: 86.75,
  rocAuc: 0.8153,
  matrizConfusion: {
    vn: 827, // Normal predicho como Normal
    fp: 45,  // Normal predicho como Lento
    fn: 89,  // Lento predicho como Normal
    vp: 50,  // Lento predicho como Lento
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

  // Estados del Simulador Individual
  const [valorRm, setValorRm] = useState(1850000);
  const [abonoDia1, setAbonoDia1] = useState(250000);
  const [comprasPrevias, setComprasPrevias] = useState(2);

  // Estados de Carga Masiva CSV
  const [resultadosLote, setResultadosLote] = useState([]);
  const [errorCsv, setErrorCsv] = useState("");

  // Cálculo automático de PCT_ABONO_DIA_1 y predicción en tiempo real
  const evaluacion = useMemo(() => {
    const vRm = Math.max(0, Number(valorRm) || 0);
    const abono = Math.min(vRm, Math.max(0, Number(abonoDia1) || 0));
    const compras = Math.max(0, Math.floor(Number(comprasPrevias) || 0));
    const pctAbono = vRm > 0 ? abono / vRm : 0;

    const pred = predecirRecaudo(vRm, abono, pctAbono, compras);
    const probPct = pred.probabilidadLento * 100;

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
      ...pred,
      probPct,
      nivelRiesgo,
      recomendacion,
    };
  }, [valorRm, abonoDia1, comprasPrevias]);

  // Procesamiento de CSV en el navegador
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
            "El CSV debe contener al menos las columnas: VALOR_RM, ABONO_DIA_1 y COMPRAS_PREVIAS."
          );
          return;
        }

        const filasProcesadas = lineas.slice(1).map((linea, i) => {
          const cols = linea.split(separador).map((c) => c.trim());
          const vRm = parseFloat(cols[idxValor]) || 0;
          const abono = parseFloat(cols[idxAbono]) || 0;
          const compras = parseInt(cols[idxCompras], 10) || 0;
          const pct = vRm > 0 ? abono / vRm : 0;
          const res = predecirRecaudo(vRm, abono, pct, compras);

          return {
            id: idxCliente !== -1 && cols[idxCliente] ? cols[idxCliente] : `Registro #${i + 1}`,
            VALOR_RM: vRm,
            ABONO_DIA_1: abono,
            PCT_ABONO_DIA_1: pct,
            COMPRAS_PREVIAS: compras,
            SALDO_PENDIENTE: Math.max(0, vRm - abono),
            PROB_LENTO: res.probabilidadLento,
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
    <div className="min-h-screen flex flex-col">
      {/* Header Ejecutivo */}
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
              <TrendingUp className="w-4 h-4" />
              Analítica Predictiva de Cartera
            </div>
            <h1 className="text-xl sm:text-2xl font-bold mt-1">
              Llantas Antares — Predictor de Recaudo Lento
            </h1>
          </div>
          <div className="flex items-center gap-3 bg-slate-800/80 px-3.5 py-2 rounded-lg border border-slate-700 text-xs">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
            <div>
              <p className="font-semibold text-slate-200">Gradient Boosting Activo</p>
              <p className="text-slate-400">Accuracy: 86.75% · ROC-AUC: 0.815</p>
            </div>
          </div>
        </div>

        {/* Navegación por pestañas */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-2 overflow-x-auto">
          <button
            onClick={() => setTabActiva("simulador")}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "simulador"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Calculator className="w-4 h-4" />
            Simulador Individual
          </button>
          <button
            onClick={() => setTabActiva("lote")}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "lote"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Upload className="w-4 h-4" />
            Evaluación Masiva (CSV)
          </button>
          <button
            onClick={() => setTabActiva("metricas")}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tabActiva === "metricas"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Métricas del Modelo
          </button>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* TAB 1: SIMULADOR INDIVIDUAL */}
        {tabActiva === "simulador" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Formulario de entrada */}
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

                {/* Escenarios rápidos de prueba */}
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
                    Escenarios de prueba rápida
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setValorRm(4500000);
                        setAbonoDia1(0);
                        setComprasPrevias(0);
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

            {/* Resultado de la predicción */}
            <section className="lg:col-span-7 flex flex-col gap-6">
              <div
                className={`rounded-xl border p-6 shadow-sm ${
                  evaluacion.clase === 1
                    ? "bg-rose-50/70 border-rose-200"
                    : "bg-emerald-50/70 border-emerald-200"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase ${
                        evaluacion.clase === 1
                          ? "bg-rose-600 text-white"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      {evaluacion.clase === 1 ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" /> Alerta: Recaudo Lento
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Recaudo Normal
                        </>
                      )}
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
                      Probabilidad de Retraso: {evaluacion.probPct.toFixed(1)}%
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">
                      Nivel de Riesgo Comercial: <strong>{evaluacion.nivelRiesgo}</strong> · Saldo
                      financiado: <strong>{formatoCOP(evaluacion.vRm - evaluacion.abono)}</strong>
                    </p>
                  </div>
                </div>

                {/* Barra de probabilidad */}
                <div className="mt-6">
                  <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1.5">
                    <span>0% (Normal)</span>
                    <span>Umbral de decisión: 50%</span>
                    <span>100% (Lento)</span>
                  </div>
                  <div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden relative">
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

              {/* Recomendación operativa */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                <div className="flex items-center gap-2 text-slate-900 font-bold mb-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  Acción Sugerida para Cartera y Crédito
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{evaluacion.recomendacion}</p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100">
                  <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500">Valor RM</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatoCOP(evaluacion.vRm)}
                    </p>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500">Abono Día 1</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatoCOP(evaluacion.abono)}
                    </p>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500">% Abono Inicial</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {(evaluacion.pctAbono * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-lg">
                    <p className="text-xs text-slate-500">Compras Previas</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">{evaluacion.compras}</p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: EVALUACIÓN MASIVA CSV */}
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
                  onClick={descargarPlantillaCsv}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Descargar Plantilla CSV
                </button>
              </div>

              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-8 cursor-pointer hover:border-slate-500 hover:bg-slate-50/60 transition">
                <Upload className="w-8 h-8 text-slate-400 mb-2" />
                <span className="text-sm font-semibold text-slate-800">
                  Haz clic para seleccionar tu archivo .CSV
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Procesamiento instantáneo 100 % local en tu navegador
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
                        {resumenLote.cantLentos} ({((resumenLote.cantLentos / resumenLote.total) * 100).toFixed(1)}%)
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
                    onClick={descargarCsvResultados}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    <Download className="w-4 h-4" />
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

        {/* TAB 3: MÉTRICAS DEL MODELO */}
        {tabActiva === "metricas" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* KPIs principales */}
            <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">Modelo Ganador</p>
                <p className="text-xl font-bold text-slate-900 mt-1">
                  {METRICAS_MODELO.algoritmo}
                </p>
                <p className="text-xs text-slate-500 mt-1">100 árboles de decisión · random_state=42</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Exactitud (Accuracy)
                </p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {METRICAS_MODELO.accuracy}%
                </p>
                <p className="text-xs text-slate-500 mt-1">Sobre conjunto de prueba (n = 1,011)</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase">Área Bajo la Curva (ROC-AUC)</p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {METRICAS_MODELO.rocAuc}
                </p>
                <p className="text-xs text-slate-500 mt-1">Capacidad de discriminación de riesgo</p>
              </div>
            </div>

            {/* Importancia de variables */}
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

            {/* Matriz de Confusión */}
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

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500">
                <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  El modelo fue exportado directamente desde scikit-learn a JavaScript puro con
                  una precisión numérica de 1.37e-09 frente al entorno original en Python.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        Llantas Antares · Sistema de Apoyo a la Decisión en Gestión de Cartera (Machine Learning)
      </footer>
    </div>
  );
}