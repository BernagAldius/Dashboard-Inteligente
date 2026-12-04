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

// Recuperar o contador acumulado existente
let total = context.get("total") ?? 250;

let consumo;

if (producao) {
    // Consumo durante o funcionamento dos equipamentos
    consumo = 0.18 + Math.random() * 0.14;
} else {
    // Consumo residual durante a inatividade
    consumo = 0.02 + Math.random() * 0.04;
}

// Arredondar o consumo por intervalo
consumo = Math.round(consumo * 1000) / 1000;

// Atualizar e preservar o contador acumulado
total = Math.round((total + consumo) * 1000) / 1000;

context.set("total", total);

msg.payload = {
    sensor_id: "sensor_006",
    tipo: "industrial",
    scenario: "industrial",
    consumo_energetico: total,
    timestamp: new Date().toISOString()
};

return msg;