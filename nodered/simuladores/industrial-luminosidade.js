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

// Iluminacao durante a producao e inatividade
const luminosidadeAlvo = producao ? 650 : 60;

let luminosidade = context.get("luminosidade") ?? 60;

// Transicao entre periodos de funcionamento
luminosidade += (luminosidadeAlvo - luminosidade) * 0.65;

// Pequenas variacoes na iluminacao
luminosidade += (Math.random() - 0.5) * 20;

luminosidade = Math.max(20, Math.min(850, luminosidade));

context.set("luminosidade", luminosidade);

msg.payload = {
    sensor_id: "ind_sensor_002",
    tipo: "industrial",
    scenario: "industrial",
    luminosidade: Math.round(luminosidade),
    timestamp: new Date().toISOString()
};

return msg;