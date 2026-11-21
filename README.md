# Llantas Antares - Sistema Predictivo de Riesgo de Recaudo

Aplicacion web en Python y Streamlit para evaluar el riesgo de Recaudo Lento (>30 dias) en remisiones de Llantas Antares.

## Variables del modelo
- VALOR_RM: Valor de la remision (COP)
- ABONO_DIA_1: Abono inicial el dia de la venta (COP)
- PCT_ABONO_DIA_1: Proporcion abonada en el dia 1 (ABONO_DIA_1 / VALOR_RM)
- COMPRAS_PREVIAS: Historial de compras previas del cliente

## Ejecucion local
pip install -r requirements.txt
streamlit run app.py

## Despliegue en Streamlit Community Cloud
1. Conectar el repositorio wilsonfernandez0124-ship-it/llantas-antares-recaudo-ai en share.streamlit.io
2. Seleccionar la rama main y el archivo principal app.py
3. Hacer clic en Deploy

