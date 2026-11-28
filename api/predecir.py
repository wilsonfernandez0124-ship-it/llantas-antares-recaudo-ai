from http.server import BaseHTTPRequestHandler
import json
import os
import joblib
import numpy as np

RUTA_MODELO = os.path.join(os.path.dirname(__file__), "modelo_recaudo_antares.joblib")
modelo = joblib.load(RUTA_MODELO)

class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            datos = json.loads(body.decode("utf-8"))

            # Soporta tanto 1 registro como una lista de registros (CSV masivo)
            registros = datos.get("registros")
            if registros is None:
                registros = [datos]

            matriz_X = []
            for item in registros:
                valor_rm = float(item.get("VALOR_RM", 0))
                abono_dia_1 = float(item.get("ABONO_DIA_1", 0))
                compras_previas = int(item.get("COMPRAS_PREVIAS", 0))
                pct_abono = abono_dia_1 / valor_rm if valor_rm > 0 else 0.0
                matriz_X.append([valor_rm, abono_dia_1, pct_abono, compras_previas])

            X = np.array(matriz_X, dtype=float)
            clases = modelo.predict(X)
            probabilidades = modelo.predict_proba(X)[:, 1]

            resultados = []
            for i in range(len(registros)):
                prob_lento = float(probabilidades[i])
                resultados.append({
                    "clase": int(clases[i]),
                    "probabilidadLento": prob_lento,
                    "probabilidadNormal": 1.0 - prob_lento,
                })

            respuesta = {
                "resultados": resultados,
                "motor": "Python + scikit-learn (.joblib)"
            }

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(respuesta).encode("utf-8"))

        except Exception as e:
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))