const configSimulacao = global.get("dashboardConfig");

if (
    global.get("dashboardConfigReady", "memoryOnly") !== true ||
    configSimulacao?.simulationEnabled !== true
) {
    return null;
}

const ciclo = 10 * 60 * 1000;
const fase = (Date.now() % ciclo) / ciclo;

let temperatura = context.get("temperatura") ?? 22;
let humidade = context.get("humidade") ?? 55;

// Ciclo simulado de aquecimento e arrefecimento
const temperaturaAlvo =
    22 + 3 * Math.sin(2 * Math.PI * fase - Math.PI / 2);

// Variacao gradual da temperatura
temperatura += (temperaturaAlvo - temperatura) * 0.15;
temperatura += (Math.random() - 0.5) * 0.2;

// Humidade relacionada com a temperatura
const humidadeAlvo = 55 - (temperatura - 22) * 2;

humidade += (humidadeAlvo - humidade) * 0.15;
humidade += (Math.random() - 0.5) * 0.8;

// Aumentos ocasionais associados a atividades domesticas
if (Math.random() < 0.03) {
    humidade += 2 + Math.random() * 3;
}

// Limites da simulacao
temperatura = Math.max(18, Math.min(26, temperatura));
humidade = Math.max(40, Math.min(70, humidade));

context.set("temperatura", temperatura);
context.set("humidade", humidade);

msg.payload = {
    sensor_id: "dom_sensor_001",
    tipo: "domotica",
    scenario: "domotica",
    temperatura: Math.round(temperatura * 10) / 10,
    humidade: Math.round(humidade * 10) / 10,
    timestamp: new Date().toISOString()
};

return msg;
