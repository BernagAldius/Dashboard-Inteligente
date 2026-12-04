require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mqtt = require('mqtt');
const http = require('http');
const fs = require("fs");
const path = require("path");
const { Server } = require('socket.io');
const { startRestSources } = require('./rest-sources');
const { startConfigWatcher } = require('./config-watcher');
const { syncSensorToFiware } = require('./fiware');

const { InfluxDB, Point } = require('@influxdata/influxdb-client');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: 'http://localhost:5173',
        methods: ['GET', 'POST']
    }
});

app.use(cors());

const PORT = 3000;

const mqttUrl = process.env.MQTT_URL;
const mqttTopic = process.env.MQTT_TOPIC;

const influxUrl = process.env.INFLUX_URL;
const influxToken = process.env.INFLUX_TOKEN;
const influxOrg = process.env.INFLUX_ORG;
const influxBucket = process.env.INFLUX_BUCKET;

const influxDB = new InfluxDB({
    url: influxUrl,
    token: influxToken,
    timeout: 60000
});

const writeApi = influxDB.getWriteApi(influxOrg, influxBucket, 'ns');

const queryApi = influxDB.getQueryApi(influxOrg);

const client = mqtt.connect(mqttUrl);


// ======================================================
// CARREGAMENTO DA CONFIGURAÇÃO DO DASHBOARD
// ======================================================

function loadDashboardConfig() {
    try {
        const activeConfigPath = path.join(
            '/config',
            'active-config.json'
        );

        const activeConfig = JSON.parse(
            fs.readFileSync(activeConfigPath, 'utf8')
        );

        const scenarioName = activeConfig.activeScenario;

        const scenarioPath = path.join(
            '/config',
            `${scenarioName}.json`
        );

        const scenarioConfig = JSON.parse(
            fs.readFileSync(scenarioPath, 'utf8')
        );

        scenarioConfig.simulationEnabled =
            activeConfig.simulationEnabled ?? true;

        return scenarioConfig;

    } catch (error) {
        console.error(
            'Erro ao carregar configuração do dashboard:',
            error.message
        );

        return null;
    }
}

// ======================================================
// ARMAZENAMENTO COMUM DE DADOS (MQTT E REST)
// ======================================================

async function saveSensorData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Dados do sensor inválidos');
    }

    if (typeof data.sensor_id !== 'string' || !data.sensor_id.trim()) {
        throw new Error('sensor_id inválido');
    }

    if (typeof data.tipo !== 'string' || !data.tipo.trim()) {
        throw new Error('tipo inválido');
    }

    const receivedDate = new Date(data.timestamp);
    const validDate = Number.isNaN(receivedDate.getTime())
        ? new Date()
        : receivedDate;

    data.timestamp = validDate.toISOString();

    const point = new Point('sensor_readings')
        .tag('sensor_id', data.sensor_id)
        .tag('tipo', data.tipo)
        .timestamp(validDate);

    const scenarioDireto =
    typeof data.scenario === 'string'
        ? data.scenario.trim()
        : '';

    const scenarioAnalytics =
        typeof data.analytics?.scenario === 'string'
            ? data.analytics.scenario.trim()
            : '';

    const scenarioNormalizado =
        scenarioDireto || scenarioAnalytics;

    if (scenarioNormalizado) {
        point.tag('scenario', scenarioNormalizado);
    }

    let fieldCount = 0;

    Object.keys(data).forEach((key) => {
        if (
            key !== 'sensor_id' &&
            key !== 'tipo' &&
            key !== 'timestamp' &&
            key !== 'scenario' &&
            key !== 'analytics'
        ) {
            const value = data[key];

            if (typeof value === 'number' && Number.isFinite(value)) {
                point.floatField(key, value);
                fieldCount++;
            }

            if (typeof value === 'boolean') {
                point.booleanField(key, value);
                fieldCount++;
            }
        }
    });

    if (data.analytics && typeof data.analytics === 'object') {
        Object.keys(data.analytics).forEach((key) => {
            if (key === 'scenario') {
                return;
            }

            const value = data.analytics[key];

            if (typeof value === 'number' && Number.isFinite(value)) {
                point.floatField(key, value);
                fieldCount++;
            }

            if (typeof value === 'boolean') {
                point.booleanField(key, value);
                fieldCount++;
            }

            if (typeof value === 'string') {
                point.stringField(key, value);
                fieldCount++;
            }

            if (Array.isArray(value)) {
                point.stringField(key, JSON.stringify(value));
                fieldCount++;
            }
        });
    }

    if (fieldCount === 0) {
        throw new Error('Leitura sem campos válidos para guardar');
    }

    writeApi.writePoint(point);
    await writeApi.flush();

    console.log('Data saved to InfluxDB:', data.sensor_id);

    try {
        await syncSensorToFiware(data);
        console.log('[FIWARE] Sensor sincronizado:', data.sensor_id);
    } catch (error) {
        console.error(
            '[FIWARE] Erro ao sincronizar sensor:',
            data.sensor_id,
            error.message
        );
    }

    io.emit('sensor-data', {
        time: data.timestamp,
        ...data
    });

    console.log('Data sent to frontend via Socket.IO');
}

// ======================================================
// INICIALIZACAO DAS FONTES REST
// ======================================================

startRestSources(saveSensorData);
startConfigWatcher(() => startRestSources(saveSensorData));

// ======================================================
// MQTT
// ======================================================

client.on('connect', () => {
    console.log('Connected to MQTT Broker');

    client.subscribe(mqttTopic, (err) => {
        if (err) {
            console.error('MQTT subscription error:', err.message);
            return;
        }

        console.log(`Subscribed to topic: ${mqttTopic}`);
    });
});

client.on('message', async (topic, message) => {
    try {
        const data = JSON.parse(message.toString());

        console.log('New Sensor Data:', data);

        await saveSensorData(data);

    } catch (error) {
        console.error('Error processing MQTT message:', error.message);
    }
});

app.get('/dashboard-config', (req, res) => {
    try {
        const requestedScenario = req.query.scenario;

        if (requestedScenario) {
            const allowedScenarios = [
                'industrial',
                'domotica',
                'agricultura'
            ];

            if (!allowedScenarios.includes(requestedScenario)) {
                return res.status(400).json({
                    error: 'Cenário inválido'
                });
            }

            const scenarioPath = path.join(
                '/config',
                `${requestedScenario}.json`
            );

            const scenarioConfig = JSON.parse(
                fs.readFileSync(scenarioPath, 'utf8')
            );

            return res.json(scenarioConfig);
        }

        const dashboardConfig = loadDashboardConfig();

        if (!dashboardConfig) {
            return res.status(500).json({
                error: 'Não foi possível carregar a configuração do dashboard'
            });
        }

        res.json(dashboardConfig);

    } catch (error) {
        console.error(
            'Erro ao carregar cenário:',
            error.message
        );

        res.status(500).json({
            error: 'Erro ao carregar cenário'
        });
    }
});

app.get('/sensor-data', async (req, res) => {
    const inicioPedido = process.hrtime.bigint();
    let ultimoMarco = inicioPedido;
    const tempos = {};

    function medirEtapa(nome) {
        const agora = process.hrtime.bigint();

        tempos[nome] = Number(agora - ultimoMarco) / 1e6;
        ultimoMarco = agora;
    }
    const allowedRanges = ['1h', '5d'];
    const requestedRange = req.query.range || '1h';

    const requestedScenario = req.query.scenario;
    const allowedScenarios = ['agricultura', 'domotica', 'industrial'];

    if (
        requestedScenario !== undefined &&
        (
            typeof requestedScenario !== 'string' ||
            !allowedScenarios.includes(requestedScenario)
        )
    ) {
        return res.status(400).json({
            error: 'Cenário inválido'
        });
    }

    if (typeof requestedRange !== 'string' ||
        !allowedRanges.includes(requestedRange)) {
        return res.status(400).json({
            error: 'Intervalo inválido'
        });
    }

    let restSensorIds = new Set();

    if (requestedScenario) {
        try {
            const scenarioPath = path.join(
                '/config',
                `${requestedScenario}.json`
            );

            const scenarioConfig = JSON.parse(
                fs.readFileSync(scenarioPath, 'utf8')
            );

            restSensorIds = new Set(
                (scenarioConfig.data_sources || [])
                    .filter(source => source.type === 'rest' && source.enabled)
                    .map(source => source.sensor_id)
                    .filter(Boolean)
            );
        } catch (error) {
            console.error('Erro ao carregar configuração:', error.message);

            return res.status(500).json({
                error: 'Erro ao carregar configuração do cenário'
            });
        }
    }

    let scenarioFilter = '';

    if (requestedScenario) {
        const scenarioValue = JSON.stringify(requestedScenario);

        scenarioFilter = `
            |> filter(fn: (r) =>
                (not exists r.scenario)
                or
                (r.scenario == "")
                or
                (r.scenario == ${scenarioValue})
            )
        `;
    }

    let postPivotFilter = '';

    if (requestedScenario) {
        const scenarioValue = JSON.stringify(requestedScenario);

        const restConditions = [...restSensorIds].map(id => {
            const idValue = JSON.stringify(id)
                .replace(/\$\{/g, '\\${');

            return `r.sensor_id == ${idValue}`;
        });

        const restFilter = restConditions.length > 0
            ? `(r.tipo == "rest" and (${restConditions.join(' or ')}))`
            : 'false';

        postPivotFilter = `
            |> filter(fn: (r) =>
                if exists r.scenario then
                    if r.scenario != "" then
                        r.scenario == ${scenarioValue}
                    else
                        r.tipo == ${scenarioValue} or ${restFilter}
                else
                    r.tipo == ${scenarioValue} or ${restFilter}
            )
        `;
    }

    const fluxQuery = `
        from(bucket: "${influxBucket}")
        |> range(start: -${requestedRange})
        |> filter(fn: (r) => r._measurement == "sensor_readings")
        ${scenarioFilter}
        |> map(fn: (r) => ({
            r with
            _field: if r._field == "scenario"
                then "__legacy_scenario"
                else r._field
        }))
        |> pivot(rowKey:["_time", "sensor_id", "tipo"], columnKey: ["_field"], valueColumn: "_value")
        |> map(fn: (r) => ({
            r with
            scenario: if exists r.scenario then
                if r.scenario != "" then
                    r.scenario
                else if exists r.__legacy_scenario then
                    r.__legacy_scenario
                else
                    ""
            else if exists r.__legacy_scenario then
                r.__legacy_scenario
            else
                ""
        }))
        |> drop(fn: (column) => column == "__legacy_scenario")
        ${postPivotFilter}
    `;

    try {
        medirEtapa('preparacao_pedido');

        const rows = await queryApi.collectRows(fluxQuery);

        medirEtapa('consulta_influxdb');

        const results = rows.map((row) => {
            const {
                result,
                table,
                _start,
                _stop,
                _time,
                _measurement,
                ...metricas
            } = row;

            metricas.time = _time;

            return metricas;
        });

        medirEtapa('transformacao_registos');
        // Identificar métricas acumuladas nos cenários configurados
        const metricasAcumuladas = new Map();

        function chaveSensor(cenario, sensorId) {
            return JSON.stringify([cenario, sensorId]);
        }

        for (const cenario of ['agricultura', 'domotica', 'industrial']) {
            const ficheiro = path.join('/config', `${cenario}.json`);

            if (!fs.existsSync(ficheiro)) {
                continue;
            }

            const configuracao = JSON.parse(
                fs.readFileSync(ficheiro, 'utf8')
            );

            for (const zona of configuracao.zones || []) {
                for (const sensor of zona.sensors || []) {
                    for (const metrica of sensor.metrics || []) {
                        if (metrica.measurement_type === 'acumulado') {
                            const chave = chaveSensor(cenario, sensor.id);

                            if (!metricasAcumuladas.has(chave)) {
                                metricasAcumuladas.set(chave, new Set());
                            }

                            metricasAcumuladas.get(chave).add(metrica.field);
                        }
                    }
                }
            }
        }

        medirEtapa('leitura_configuracoes');
        // Ordenar cronologicamente para calcular diferenças
        const temposRegistos = new Map();

        for (const registo of results) {
            if (!temposRegistos.has(registo.time)) {
                temposRegistos.set(
                    registo.time,
                    Date.parse(registo.time)
                );
            }
        }

        results.sort((a, b) =>
            temposRegistos.get(a.time) -
            temposRegistos.get(b.time)
        );

        temposRegistos.clear();

        medirEtapa('ordenacao_cronologica');
        // Última leitura de cada métrica por sensor
        const anteriores = new Map();

        for (const registo of results) {
            const cenario = registo.scenario || registo.tipo;

            const campos = metricasAcumuladas.get(
                chaveSensor(cenario, registo.sensor_id)
            );

            if (!campos) {
                continue;
            }

            for (const campo of campos) {
                const valor = registo[campo];

                if (typeof valor !== 'number') {
                    continue;
                }

                const chave = JSON.stringify([
                    cenario,
                    registo.sensor_id,
                    campo
                ]);

                const anterior = anteriores.get(chave);

                if (anterior !== undefined) {
                    const diferenca = valor - anterior;

                    // Uma diminuição pode indicar reinicialização do contador
                    registo[`${campo}_intervalo`] =
                        diferenca >= 0 ? diferenca : null;
                } else {
                    // Não existe leitura anterior dentro da janela consultada
                    registo[`${campo}_intervalo`] = null;
                }

                anteriores.set(chave, valor);
            }
        }

        medirEtapa('calculo_incrementos');

        function responderComMedicao(dados) {
            medirEtapa('filtragem_final');

            const resposta = res.json(dados);

            medirEtapa('preparacao_resposta');

            const totalMs =
                Number(process.hrtime.bigint() - inicioPedido) / 1e6;

            console.log('[PERF] sensor-data', JSON.stringify({
                cenario: requestedScenario || 'todos',
                intervalo: requestedRange,
                registos_influxdb: rows.length,
                registos_devolvidos: dados.length,
                tempos_ms: tempos,
                total_ms: totalMs
            }));

            return resposta;
        }

        if (!requestedScenario) {
            return responderComMedicao(results);
        }

        const filteredResults = results.filter(registo => {
            // Se a leitura declara o cenário, essa identificação prevalece.
            if (registo.scenario) {
                return registo.scenario === requestedScenario;
            }

            // Compatibilidade com sensores específicos já existentes.
            if (registo.tipo === requestedScenario) {
                return true;
            }

            // Fontes REST associadas explicitamente ao cenário.
            return registo.tipo === 'rest' &&
                restSensorIds.has(registo.sensor_id);
        });

        return responderComMedicao(filteredResults);
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: 'Error fetching sensor data'
        });
    }
});

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

process.on('SIGINT', async () => {
    console.log('Closing InfluxDB connection...');
    await writeApi.close();
    process.exit();
});