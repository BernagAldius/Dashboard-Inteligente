const configSimulacao = global.get("dashboardConfig");

if (
    global.get("dashboardConfigReady", "memoryOnly") !== true ||
    configSimulacao?.simulationEnabled !== true
) {
    return null;
}

msg.payload = {
    sensor_id: "sensor_003",
    tipo: "movimento",
    scenario: "agricultura",
    movimento: Math.random() > 0.7,
    timestamp: new Date().toISOString()
};

return msg;