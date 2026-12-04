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

// Temperatura minima de madrugada e maxima durante a tarde
const temperaturaAlvo = 22 + 8 *
    Math.cos(2 * Math.PI * (hora - 15) / 24);

let temperatura = context.get("temperatura") ?? 22;
let humidade = context.get("humidade") ?? 65;

// Evolucao gradual da temperatura
temperatura += (temperaturaAlvo - temperatura) * 0.3;
temperatura += (Math.random() - 0.5) * 0.4;

// Humidade relativa associada a temperatura
const humidadeAlvo = 65 - (temperatura - 22) * 2;

humidade += (humidadeAlvo - humidade) * 0.3;
humidade += (Math.random() - 0.5) * 0.8;

// Limites da simulacao
temperatura = Math.max(12, Math.min(32, temperatura));
humidade = Math.max(40, Math.min(90, humidade));

context.set("temperatura", temperatura);
context.set("humidade", humidade);

msg.payload = {
    sensor_id: "sensor_001",
    tipo: "ambiental",
    scenario: "agricultura",
    temperatura: Math.round(temperatura * 10) / 10,
    humidade: Math.round(humidade * 10) / 10,
    timestamp: new Date().toISOString()
};

return msg;