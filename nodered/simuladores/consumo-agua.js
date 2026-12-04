const configSimulacao = global.get("dashboardConfig");

if (
    global.get("dashboardConfigReady", "memoryOnly") !== true ||
    configSimulacao?.simulationEnabled !== true
) {
    return null;
}

const ciclo = 10 * 60 * 1000;
const fase = (Date.now() % ciclo) / ciclo;
const hora = fase * 24;

let total = context.get("total") ?? 125;
let consumo = 0;

// Banho durante a manha
if (hora >= 7 && hora < 7.5) {
    consumo = 1.5 + Math.random() * 1.5;
}

// Lavagem de loica
else if (
    (hora >= 13 && hora < 13.5) ||
    (hora >= 20 && hora < 20.5)
) {
    consumo = 1 + Math.random();
}

// Utilizacao ocasional de torneiras
else if (hora >= 6 && hora < 23) {
    if (Math.random() < 0.15) {
        consumo = 0.5 + Math.random();
    }
}

// Atualizar o contador acumulado
total = Math.round((total + consumo) * 100) / 100;

context.set("total", total);

msg.payload = {
    sensor_id: "sensor_005",
    tipo: "domotica",
    scenario: "domotica",
    consumo_agua: total,
    timestamp: new Date().toISOString()
};

return msg;
