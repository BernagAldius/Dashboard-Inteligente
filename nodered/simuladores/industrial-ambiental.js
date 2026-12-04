const configSimulacao = global.get("dashboardConfig");

if (
    global.get("dashboardConfigReady", "memoryOnly") !== true ||
    configSimulacao?.simulationEnabled !== true
) {
    return null;
}

// Ciclo diario acelerado: 10 minutos = 24 horas
const agora = Date.now();
const ciclo = 10 * 60 * 1000;
const hora = ((agora % ciclo) / ciclo) * 24;

// Periodo de atividade industrial
const producao = hora >= 6 && hora < 18;

// Valores de referencia
const temperaturaAlvo = producao ? 28 : 20;

let temperatura = context.get("temperatura") ?? 22;
let humidade = context.get("humidade") ?? 55;

// Evolucao gradual da temperatura
temperatura += (temperaturaAlvo - temperatura) * 0.18;
temperatura += (Math.random() - 0.5) * 0.4;

// Humidade relacionada com a temperatura
const humidadeAlvo = 58 - (temperatura - 20) * 1.5;

humidade += (humidadeAlvo - humidade) * 0.18;
humidade += (Math.random() - 0.5) * 0.8;

// Limites fisicos da simulacao
temperatura = Math.max(18, Math.min(32, temperatura));
humidade = Math.max(35, Math.min(75, humidade));

// Preservar o estado entre leituras
context.set("temperatura", temperatura);
context.set("humidade", humidade);

msg.payload = {
    sensor_id: "ind_sensor_001",
    tipo: "industrial",
    scenario: "industrial",
    temperatura: Math.round(temperatura * 10) / 10,
    humidade: Math.round(humidade * 10) / 10,
    timestamp: new Date().toISOString()
};

return msg;