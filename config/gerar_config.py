import os
import json
import shutil
import sys
from pathlib import Path

CONFIG_DIR = Path(os.environ.get("DASHBOARD_CONFIG_DIR", Path(__file__).resolve().parent))
TXT_FILE = CONFIG_DIR / "configuracao_utilizador.txt"

CENARIOS_VALIDOS = {"domotica", "industrial", "agricultura"}

import tempfile


def guardar_json_seguro(destino, dados):
    temporario = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=destino.parent,
            prefix=f".{destino.name}.",
            suffix=".tmp",
            delete=False
        ) as ficheiro:
            temporario = Path(ficheiro.name)
            json.dump(dados, ficheiro, indent=2, ensure_ascii=False)
            ficheiro.write("\n")
            ficheiro.flush()
            os.fsync(ficheiro.fileno())

        os.replace(temporario, destino)

    finally:
        if temporario is not None and temporario.exists():
            temporario.unlink()

# Campos que podem ser definidos para cada nova métrica
CAMPOS_METRICA = {
    "nome",
    "unidade",
    "tipo",
    "sensor",
    "min",
    "max",
    "grafico",
    "cenario",
}


def ler_configuracao():
    configuracao = {}

    with TXT_FILE.open("r", encoding="utf-8") as ficheiro:
        for numero_linha, linha in enumerate(ficheiro, start=1):
            linha = linha.strip()

            # Ignorar linhas vazias e comentários
            if not linha or linha.startswith("#"):
                continue

            if "=" not in linha:
                raise ValueError(
                    f"Linha {numero_linha} inválida: falta o sinal '='."
                )

            chave, valor = linha.split("=", 1)

            chave = chave.strip()
            valor = valor.strip()

            if not chave:
                raise ValueError(
                    f"Linha {numero_linha} inválida: chave vazia."
                )

            configuracao[chave] = valor

    return configuracao

def identificar_novas_metricas(configuracao):
    novas_metricas = {}

    for chave, valor in configuracao.items():
        if not chave.startswith("metrica_"):
            continue

        restante = chave[len("metrica_"):]

        campo_encontrado = None
        nome_metrica = restante

        for campo in CAMPOS_METRICA:
            sufixo = f"_{campo}"

            if restante.endswith(sufixo):
                nome_metrica = restante[:-len(sufixo)]
                campo_encontrado = campo
                break

        if not nome_metrica:
            raise ValueError(
                f"Nome de métrica inválido: '{chave}'."
            )

        if nome_metrica not in novas_metricas:
            novas_metricas[nome_metrica] = {}

        if campo_encontrado:
            novas_metricas[nome_metrica][campo_encontrado] = valor
        else:
            novas_metricas[nome_metrica]["ativo"] = valor

    return novas_metricas

def validar_novas_metricas(configuracao):
    novas_metricas = identificar_novas_metricas(configuracao)

    campos_obrigatorios = {
        "ativo", "nome", "unidade",
        "tipo", "sensor", "min", "max"
    }

    for identificador, dados in novas_metricas.items():
        em_falta = campos_obrigatorios - dados.keys()

        if em_falta:
            raise ValueError(
                f"Métrica '{identificador}': "
                f"faltam os campos {', '.join(sorted(em_falta))}."
            )

        if dados["ativo"].lower() not in {"true", "false"}:
            raise ValueError(
                f"Métrica '{identificador}': "
                "o estado deve ser true ou false."
            )

        dados["ativo"] = dados["ativo"].lower() == "true"

        cenario_metrica = dados.get("cenario", "").strip().lower()

        if cenario_metrica not in CENARIOS_VALIDOS:
            raise ValueError(
                f"Métrica '{identificador}': "
                "indique um cenário válido "
                "(domotica, industrial ou agricultura)."
            )

        dados["cenario"] = cenario_metrica

        if dados["tipo"] not in {"instantaneo", "acumulado"}:
            raise ValueError(
                f"Métrica '{identificador}': "
                "o tipo deve ser instantaneo ou acumulado."
            )

        grafico = dados.get("grafico", "automatico").lower()

        if grafico not in {"automatico", "linha", "barra"}:
            raise ValueError(
                f"Métrica '{identificador}': "
                "o gráfico deve ser automatico, linha ou barra."
            )

        if grafico == "automatico":
            grafico = (
                "barra"
                if dados["tipo"] == "acumulado"
                else "linha"
            )

        dados["grafico"] = grafico

        if not dados["nome"].strip():
            raise ValueError(
                f"Métrica '{identificador}': nome vazio."
            )

        if not dados["sensor"].strip():
            raise ValueError(
                f"Métrica '{identificador}': sensor vazio."
            )

        try:
            minimo = float(dados["min"])
            maximo = float(dados["max"])
        except ValueError:
            raise ValueError(
                f"Métrica '{identificador}': "
                "os limites devem ser números."
            )

        if minimo >= maximo:
            raise ValueError(
                f"Métrica '{identificador}': "
                "o mínimo deve ser inferior ao máximo."
            )

        dados["min"] = minimo
        dados["max"] = maximo

    return novas_metricas

def validar_configuracao(configuracao):
    if configuracao.get("cenario") not in CENARIOS_VALIDOS:
        raise ValueError(
            "Cenário inválido. Utilize: domotica, industrial ou agricultura."
        )

    configuracao.setdefault("simulacao_ativa", "true")

    campos_booleanos = ["simulacao_ativa"]

    for cenario in sorted(CENARIOS_VALIDOS):
        for metrica in [
            "temperatura",
            "humidade",
            "luminosidade",
            "movimento"
        ]:
            campos_booleanos.append(f"{cenario}_{metrica}")

    # Validar campos booleanos
    for campo in campos_booleanos:
        valor = configuracao.get(campo, "").lower()

        if valor not in {"true", "false"}:
            raise ValueError(
                f"O campo '{campo}' deve ter o valor true ou false."
            )

        configuracao[campo] = valor == "true"

    # Validar limites de cada cenário
    for cenario in sorted(CENARIOS_VALIDOS):
        for metrica in [
            "temperatura",
            "humidade",
            "luminosidade"
        ]:
            campo_min = f"{cenario}_{metrica}_min"
            campo_max = f"{cenario}_{metrica}_max"

            try:
                minimo = float(configuracao[campo_min])
                maximo = float(configuracao[campo_max])
            except (KeyError, ValueError):
                raise ValueError(
                    f"Limites inválidos para '{cenario}_{metrica}'."
                )

            if not float("-inf") < minimo < maximo < float("inf"):
                raise ValueError(
                    f"Limites inválidos para '{cenario}_{metrica}': "
                    "o mínimo deve ser inferior ao máximo."
                )

            configuracao[campo_min] = minimo
            configuracao[campo_max] = maximo

    print("Configuração validada com sucesso.")
    print(f"Cenário selecionado: {configuracao['cenario']}")

def remover_metricas_de_outros_cenarios(dados, novas_metricas, cenario):
    for identificador, definicao in novas_metricas.items():

        if definicao["cenario"] == cenario:
            continue

        for zona in dados["zones"]:
            for sensor in zona["sensors"]:

                if sensor["id"] != definicao["sensor"]:
                    continue

                sensor["metrics"] = [
                    metrica
                    for metrica in sensor["metrics"]
                    if metrica["field"] != identificador
                ]

            zona["sensors"] = [
                sensor
                for sensor in zona["sensors"]
                if not (
                    sensor["id"] == definicao["sensor"]
                    and sensor.get("type") == "personalizado"
                    and not sensor["metrics"]
                )
            ]

        dados["dashboard"]["charts"].pop(identificador, None)

def aplicar_novas_metricas(dados, novas_metricas):
    for identificador, definicao in novas_metricas.items():

        sensor_encontrado = None

        # Procurar o sensor indicado na configuração
        for zona in dados["zones"]:
            for sensor in zona["sensors"]:
                if sensor["id"] == definicao["sensor"]:
                    sensor_encontrado = sensor
                    break

            if sensor_encontrado:
                break

        # Criar o sensor caso ainda não exista
        if sensor_encontrado is None:
            sensor_encontrado = {
                "id": definicao["sensor"],
                "name": f"Sensor {definicao['nome']}",
                "type": "personalizado",
                "metrics": []
            }

            dados["zones"][0]["sensors"].append(sensor_encontrado)

        # Procurar a métrica para evitar duplicados
        metrica_encontrada = None

        for metrica in sensor_encontrado["metrics"]:
            if metrica["field"] == identificador:
                metrica_encontrada = metrica
                break

        if metrica_encontrada is None:
            metrica_encontrada = {}
            sensor_encontrado["metrics"].append(metrica_encontrada)

        metrica_encontrada.update({
            "field": identificador,
            "label": definicao["nome"],
            "unit": definicao["unidade"],
            "data_type": "number",
            "measurement_type": definicao["tipo"],
            "chart_type": definicao["grafico"],
            "alerts": {
                "min": definicao["min"],
                "max": definicao["max"]
            }
        })

        # Atualizar a visibilidade da métrica
        dados["dashboard"]["charts"][identificador] = definicao["ativo"]

        print(f"Métrica '{identificador}' configurada com sucesso.")


def validar_fontes_rest(configuracao):
    from urllib.parse import urlsplit
    import ipaddress

    campos = {
        "nome", "url", "intervalo", "sensor",
        "metrica", "campo_json", "unidade",
        "min", "max", "cenario"
    }
    fontes = {}

    for chave, valor in configuracao.items():
        if not chave.startswith("fonte_"):
            continue

        restante = chave[len("fonte_"):]
        identificador = restante
        campo = "ativo"

        for candidato in sorted(campos, key=len, reverse=True):
            if restante.endswith("_" + candidato):
                identificador = restante[:-(len(candidato) + 1)]
                campo = candidato
                break

        if not identificador:
            raise ValueError(f"Fonte REST inválida: {chave}")

        fontes.setdefault(identificador, {})[campo] = valor

    resultado = []

    for identificador, dados in fontes.items():
        obrigatorios = campos | {"ativo"}
        em_falta = obrigatorios - dados.keys()

        if em_falta:
            raise ValueError(
                f"Fonte '{identificador}': faltam "
                f"{', '.join(sorted(em_falta))}"
            )

        if dados["ativo"].lower() not in {"true", "false"}:
            raise ValueError(
                f"Fonte '{identificador}': ativo deve ser true ou false"
            )

        cenario_fonte = dados["cenario"].strip().lower()

        if cenario_fonte not in CENARIOS_VALIDOS:
            raise ValueError(
                f"Fonte '{identificador}': "
                "indique um cenário válido "
                "(domotica, industrial ou agricultura)."
            )

        try:
            intervalo = int(dados["intervalo"])
        except ValueError:
            raise ValueError(
                f"Fonte '{identificador}': intervalo inválido"
            )

        if intervalo < 30:
            raise ValueError(
                f"Fonte '{identificador}': intervalo mínimo de 30 segundos"
            )

        url = urlsplit(dados["url"])

        if url.scheme not in {"http", "https"} or not url.hostname:
            raise ValueError(
                f"Fonte '{identificador}': URL HTTP/HTTPS inválida"
            )

        if url.username or url.password or url.fragment:
            raise ValueError(
                f"Fonte '{identificador}': URL não permitida"
            )

        # Nesta primeira versão, só aceitamos HTTPS público.
        # Fontes da rede local exigirão autorização explícita.
        if url.scheme != "https":
            raise ValueError(
                f"Fonte '{identificador}': utilize HTTPS nesta fase"
            )

        try:
            endereco = ipaddress.ip_address(url.hostname)
            if not endereco.is_global:
                raise ValueError(
                    f"Fonte '{identificador}': endereço privado não permitido"
                )
        except ValueError as erro:
            if "não permitido" in str(erro):
                raise

        if not all(
            dados[campo].strip()
            for campo in {"nome", "sensor", "metrica", "campo_json"}
        ):
            raise ValueError(
                f"Fonte '{identificador}': campos obrigatórios vazios"
            )

        try:
            minimo = float(dados["min"])
            maximo = float(dados["max"])
        except (ValueError, TypeError):
            raise ValueError(
                f"Fonte '{identificador}': limites min/max inválidos"
            )

        import math

        if not math.isfinite(minimo) or not math.isfinite(maximo):
            raise ValueError(
                f"Fonte '{identificador}': limites devem ser números finitos"
            )

        if minimo >= maximo:
            raise ValueError(
                f"Fonte '{identificador}': min deve ser inferior a max"
            )

        resultado.append({
            "id": identificador,
            "scenario": cenario_fonte,
            "enabled": dados["ativo"].lower() == "true",
            "name": dados["nome"],
            "type": "rest",
            "method": "GET",
            "url": dados["url"],
            "interval_seconds": intervalo,
            "sensor_id": dados["sensor"],
            "metric": dados["metrica"],
            "json_path": dados["campo_json"],
            "unit": dados["unidade"],
            "min": minimo,
            "max": maximo
        })

    return resultado

def aplicar_fontes_rest(dados, fontes_rest):
    if not dados.get("zones"):
        raise ValueError("O cenário não contém zonas para registar sensores REST.")

    for fonte in fontes_rest:
        sensor_id = fonte["sensor_id"]
        campo = fonte["metric"]

        # Procurar o sensor em todas as zonas
        sensor_encontrado = None

        for zona in dados["zones"]:
            for sensor in zona["sensors"]:
                if sensor["id"] == sensor_id:
                    sensor_encontrado = sensor
                    break

            if sensor_encontrado is not None:
                break

        # Criar o sensor caso não exista
        if sensor_encontrado is None:
            sensor_encontrado = {
                "id": sensor_id,
                "name": fonte["name"],
                "type": "rest",
                "metrics": []
            }

            dados["zones"][0]["sensors"].append(sensor_encontrado)

        # Procurar a métrica para evitar duplicados
        metrica_encontrada = None

        for metrica in sensor_encontrado["metrics"]:
            if metrica["field"] == campo:
                metrica_encontrada = metrica
                break

        if metrica_encontrada is None:
            metrica_encontrada = {}
            sensor_encontrado["metrics"].append(metrica_encontrada)

        # Atualizar os dados apresentados pelo Grafana
        metrica_encontrada.update({
            "field": campo,
            "label": campo.replace("_", " ").title(),
            "unit": fonte["unit"],
            "data_type": "number",
            "measurement_type": "instantaneo",
            "chart_type": "linha",
            "alerts": {
                "min": fonte["min"],
                "max": fonte["max"]
            }
        })

        print(f"Sensor REST '{sensor_id}' / métrica '{campo}' configurado.")


def atualizar_json(configuracao, cenario=None):
    if cenario is None:
        cenario = configuracao["cenario"]

    json_file = CONFIG_DIR / f"{cenario}.json"

    if not json_file.exists():
        raise FileNotFoundError(
            f"Não foi encontrado o ficheiro '{json_file.name}'."
        )

    # Ler configuração JSON existente
    with json_file.open("r", encoding="utf-8") as ficheiro:
        dados = json.load(ficheiro)

    # Atualizar visibilidade dos gráficos por cenário
    for campo in [
        "temperatura",
        "humidade",
        "luminosidade",
        "movimento"
    ]:
        dados["dashboard"]["charts"][campo] = (
            configuracao[f"{cenario}_{campo}"]
        )

    # Atualizar os limites das métricas comuns por cenário
    for zona in dados["zones"]:
        for sensor in zona["sensors"]:
            for metrica in sensor["metrics"]:
                campo = metrica["field"]

                if campo in {
                    "temperatura",
                    "humidade",
                    "luminosidade"
                }:
                    metrica["alerts"]["min"] = (
                        configuracao[f"{cenario}_{campo}_min"]
                    )
                    metrica["alerts"]["max"] = (
                        configuracao[f"{cenario}_{campo}_max"]
                    )
    # Validar todas as métricas personalizadas
    novas_metricas = validar_novas_metricas(configuracao)

    remover_metricas_de_outros_cenarios(
        dados, novas_metricas, cenario
    )

    # Selecionar apenas as métricas pertencentes ao cenário
    metricas_cenario = {
        identificador: definicao
        for identificador, definicao in novas_metricas.items()
        if definicao["cenario"] == cenario
    }

    aplicar_novas_metricas(dados, metricas_cenario)

    # Configurar fontes externas REST por cenário
    fontes_anteriores = dados.get("data_sources", [])
    fontes_rest = validar_fontes_rest(configuracao)

    dados["data_sources"] = [
        fonte
        for fonte in fontes_rest
        if fonte["scenario"] == cenario
    ]

    # Remover sensores anteriormente geridos pelas fontes REST
    ids_rest_anteriores = {
        fonte["sensor_id"]
        for fonte in fontes_anteriores
        if fonte.get("sensor_id")
    }

    for zona in dados["zones"]:
        zona["sensors"] = [
            sensor
            for sensor in zona["sensors"]
            if not (
                sensor.get("type") == "rest"
                and sensor.get("id") in ids_rest_anteriores
            )
        ]

    # Registar novamente os sensores REST a partir da configuração atual
    aplicar_fontes_rest(dados, dados["data_sources"])

    print(
        f"{len(dados['data_sources'])} fonte(s) REST configurada(s)."
    )

    print(f"Configuração preparada para '{json_file.name}'.")

    backup_file = json_file.with_suffix(".json.bak")

    if not backup_file.exists():
        shutil.copy2(json_file, backup_file)
        print(f"Backup original criado: '{backup_file.name}'.")
    else:
        print(f"Backup original já existente: '{backup_file.name}'.")

    guardar_json_seguro(json_file, dados)

    print(f"Ficheiro '{json_file.name}' atualizado com sucesso.")

    return json_file, dados

def atualizar_cenario_ativo(configuracao):
    active_file = CONFIG_DIR / "active-config.json"

    if not active_file.exists():
        raise FileNotFoundError(
            "Não foi encontrado o ficheiro 'active-config.json'."
        )

    with active_file.open("r", encoding="utf-8") as ficheiro:
        dados = json.load(ficheiro)

    dados["activeScenario"] = configuracao["cenario"]
    dados["simulationEnabled"] = configuracao["simulacao_ativa"]

    guardar_json_seguro(active_file, dados)

    print(
        f"Cenário ativo atualizado para '{configuracao['cenario']}'."
    )

if __name__ == "__main__":
    try:
        config = ler_configuracao()
        validar_configuracao(config)

        # Validar todas as definições antes de alterar os ficheiros
        validar_novas_metricas(config)
        validar_fontes_rest(config)

        # Sincronizar os cenários inativos
        for cenario in sorted(CENARIOS_VALIDOS):
            if cenario != config["cenario"]:
                atualizar_json(config, cenario)

        # Atualizar o cenário selecionado
        json_file, dados = atualizar_json(config)

        # Atualizar o cenário ativo
        atualizar_cenario_ativo(config)

        print("\nPré-visualização da configuração:")
        print(json.dumps(dados, indent=2, ensure_ascii=False))

        print(
            f"\nConfiguração aplicada com sucesso a '{json_file.name}'."
        )

    except (OSError, ValueError, KeyError, IndexError, json.JSONDecodeError) as erro:
        print(f"\nERRO: {erro}")
        sys.exit(1)