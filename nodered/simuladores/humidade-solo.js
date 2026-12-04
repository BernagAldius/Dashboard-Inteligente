const configSimulacao = global.get("dashboardConfig");

if (
    global.get("dashboardConfigReady", "memoryOnly") !== true ||
    configSimulacao?.simulationEnabled !== true
) {
    return null;
}

let humidade = context.get("humidade") ?? 60;
let irrigacao = context.get("irrigacao") ?? false;

if (irrigacao) {
    // A irrigacao aumenta gradualmente a humidade
    humidade += 1.2 + Math.random() * 0.4;

    if (humidade >= 65) {
        irrigacao = false;
    }
} else {
    // Evaporacao e absorcao pelas plantas
    humidade -= 0.2 + Math.random() * 0.3;

    if (humidade <= 35) {
        irrigacao = true;
    }
}

// Garantir valores fisicamente aceitaveis
humidade = Math.max(0, Math.min(100, humidade));

// Preservar o estado entre leituras
context.set("humidade", humidade);
context.set("irrigacao", irrigacao);

msg.payload = {
    sensor_id: "sensor_004",
    tipo: "agricultura",
    scenario: "agricultura",
    humidade_solo: Math.round(humidade * 10) / 10,
    timestamp: new Date().toISOString()
};

return msg;