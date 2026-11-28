import os
import joblib
import pandas as pd
import streamlit as st

st.set_page_config(
    page_title="Llantas Antares | Riesgo de Recaudo",
    page_icon="🛞",
    layout="wide",
)

st.markdown(
    """
    <style>
    @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(14px); }
        to { opacity: 1; transform: translateY(0); }
    }
    .hero-box {
        background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 65%, #2563eb 100%);
        color: white;
        padding: 1.8rem 2.2rem;
        border-radius: 14px;
        margin-bottom: 1.4rem;
        animation: fadeInUp 0.5s ease-out;
    }
    .card-box {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 1.1rem 1.2rem;
        box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
        transition: transform 0.2s ease;
        animation: fadeInUp 0.6s ease-out;
    }
    .card-box:hover {
        transform: translateY(-3px);
    }
    .alert-risk {
        background: #fef2f2;
        border-left: 6px solid #ef4444;
        color: #7f1d1d;
        padding: 1.3rem;
        border-radius: 12px;
        animation: fadeInUp 0.4s ease-out;
    }
    .alert-safe {
        background: #ecfdf5;
        border-left: 6px solid #10b981;
        color: #064e3b;
        padding: 1.3rem;
        border-radius: 12px;
        animation: fadeInUp 0.4s ease-out;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

MODEL_PATH = "modelo_recaudo_antares.joblib"
FEATURES_ORDEN = ["VALOR_RM", "ABONO_DIA_1", "PCT_ABONO_DIA_1", "COMPRAS_PREVIAS"]


@st.cache_resource(show_spinner="Cargando modelo predictivo...")
def cargar_modelo(ruta: str):
    if not os.path.exists(ruta):
        raise FileNotFoundError(f"No se encontro '{ruta}' en la carpeta del proyecto.")
    return joblib.load(ruta)


st.markdown(
    """
    <div class="hero-box">
        <h1 style="margin:0 0 0.4rem 0;">🛞 Llantas Antares - Evaluador de Recaudo</h1>
        <p style="margin:0; color:#dbeafe;">
            Prediccion de riesgo de recaudo lento (&gt;30 dias) a partir de variables comerciales clave.
        </p>
    </div>
    """,
    unsafe_allow_html=True,
)

try:
    modelo = cargar_modelo(MODEL_PATH)
    modelo_ok = True
except Exception as e:
    modelo_ok = False
    st.error(f"Error al cargar el modelo: {e}")

col_izq, col_der = st.columns([1, 1.15], gap="large")

with col_izq:
    st.subheader("Datos de la Remision")
    with st.form("form_recaudo"):
        valor_rm = st.number_input(
            "Valor de la Remision - VALOR_RM (COP)",
            min_value=10000.0,
            max_value=500000000.0,
            value=3200000.0,
            step=100000.0,
        )
        abono_dia_1 = st.number_input(
            "Abono Dia 1 - ABONO_DIA_1 (COP)",
            min_value=0.0,
            max_value=500000000.0,
            value=0.0,
            step=50000.0,
        )
        compras_previas = st.number_input(
            "Compras Previas - COMPRAS_PREVIAS",
            min_value=0,
            max_value=500,
            value=5,
            step=1,
        )
        pct_abono = (abono_dia_1 / valor_rm) if valor_rm > 0 else 0.0
        st.caption(f"Porcentaje abono Dia 1 (PCT_ABONO_DIA_1): **{pct_abono * 100:.2f}%**")
        st.form_submit_button("Evaluar Riesgo", type="primary", use_container_width=True, disabled=not modelo_ok)

with col_der:
    st.subheader("Resultado de la Prediccion")
    if not modelo_ok:
        st.warning("Sube el archivo del modelo para habilitar las predicciones.")
    elif abono_dia_1 > valor_rm:
        st.error("El abono inicial no puede ser mayor que el valor de la remision.")
    else:
        entrada = pd.DataFrame(
            [[valor_rm, abono_dia_1, pct_abono, int(compras_previas)]],
            columns=FEATURES_ORDEN,
        )
        pred = int(modelo.predict(entrada)[0])
        prob = float(modelo.predict_proba(entrada)[0][1]) if hasattr(modelo, "predict_proba") else float(pred)

        m1, m2, m3 = st.columns(3)
        with m1:
            st.markdown(f'<div class="card-box"><small>Prob. Mora &gt;30d</small><h3>{prob*100:.1f}%</h3></div>', unsafe_allow_html=True)
        with m2:
            st.markdown(f'<div class="card-box"><small>Saldo Credito</small><h3></h3></div>', unsafe_allow_html=True)
        with m3:
            st.markdown(f'<div class="card-box"><small>Abono Inicial</small><h3>{pct_abono*100:.1f}%</h3></div>', unsafe_allow_html=True)

        st.markdown("<br>", unsafe_allow_html=True)

        if pred == 1:
            st.markdown(
                f"""
                <div class="alert-risk">
                    <h3 style="margin-top:0;">⚠️ Riesgo Alto de Recaudo Lento (&gt;30 dias)</h3>
                    <p style="margin:0;">Probabilidad estimada: <strong>{prob*100:.1f}%</strong>. Se recomienda exigir mayor abono inicial o revisar cupo.</p>
                </div>
                """,
                unsafe_allow_html=True,
            )
        else:
            st.markdown(
                f"""
                <div class="alert-safe">
                    <h3 style="margin-top:0;">✅ Pago Normal Estimado (&le;30 dias)</h3>
                    <p style="margin:0;">Probabilidad de recaudo lento: <strong>{prob*100:.1f}%</strong>. Condiciones favorables.</p>
                </div>
                """,
                unsafe_allow_html=True,
            )
