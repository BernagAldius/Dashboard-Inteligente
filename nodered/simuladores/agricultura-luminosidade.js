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

let luminosidade = 0;

// Luz natural entre as 06h e as 18h
if (hora >= 6 && hora < 18) {
    luminosidade = 900 *
        Math.sin(Math.PI * (hora - 6) / 12);

    // Pequenas variacoes ambientais
    luminosidade *= 0.9 + Math.random() * 0.1;
} else {
    // Luminosidade residual durante a noite
    luminosidade = Math.random() * 5;
}

luminosidade = Math.max(0, Math.min(1000, luminosidade));

msg.payload = {
    sensor_id: "sensor_002",
    tipo: "luminosidade",
    scenario: "agricultura",
    luminosidade: Math.round(luminosidade),
    timestamp: new Date().toISOString()
};

return msg;