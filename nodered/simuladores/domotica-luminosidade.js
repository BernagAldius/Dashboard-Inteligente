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

let luminosidade = context.get("luminosidade") ?? 100;

// Iluminacao natural durante o dia
let luzNatural = 0;

if (hora >= 6 && hora <= 18) {
    luzNatural =
        800 * Math.sin(Math.PI * (hora - 6) / 12);
}

// Iluminacao artificial de manha e ao final do dia
let luzArtificial = 0;

if ((hora >= 6 && hora < 8) ||
    (hora >= 18 && hora < 23)) {
    luzArtificial = 250;
}

// Luminosidade residual
const luminosidadeAlvo =
    5 + luzNatural + luzArtificial;

// Transicao gradual entre valores
luminosidade +=
    (luminosidadeAlvo - luminosidade) * 0.25;

luminosidade += (Math.random() - 0.5) * 10;

// Limites da simulacao
luminosidade = Math.max(5, Math.min(900, luminosidade));

context.set("luminosidade", luminosidade);

msg.payload = {
    sensor_id: "dom_sensor_002",
    tipo: "domotica",
    scenario: "domotica",
    luminosidade: Math.round(luminosidade),
    timestamp: new Date().toISOString()
};

return msg;
