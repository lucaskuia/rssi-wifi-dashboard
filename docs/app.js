const state = {
  customers: [],
  filter: "all",
  query: "",
  selectedId: null
};

const table = document.querySelector("#customersTable");
const detailPanel = document.querySelector("#detailPanel");
const searchInput = document.querySelector("#searchInput");
const refreshButton = document.querySelector("#refreshButton");
const listToolbar = document.querySelector("#listToolbar");
const listView = document.querySelector("#listView");
const customerView = document.querySelector("#customerView");
const customerHead = document.querySelector("#customerHead");
const badDevicesList = document.querySelector("#badDevicesList");
const backButton = document.querySelector("#backButton");

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    state.filter = button.dataset.filter;
    renderList();
  });
});

searchInput.addEventListener("input", (event) => {
  state.query = event.target.value.trim().toLowerCase();
  renderList();
});

refreshButton.addEventListener("click", loadDashboard);
backButton.addEventListener("click", showListView);

loadDashboard();

async function loadDashboard() {
  setLoading(true);

  try {
    const response = await fetch("./data/mock-customers.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const customers = await response.json();
    const dashboard = buildDashboard(customers);

    state.customers = dashboard.customers;
    state.selectedId = dashboard.customers[0]?.clientId || null;

    document.querySelector("#sourceStatus").textContent = "Fonte: GitHub Pages";
    document.querySelector("#updatedAt").textContent = `Atualizado ${formatDateTime(dashboard.generatedAt)}`;
    document.querySelector("#totalCount").textContent = dashboard.summary.total;
    document.querySelector("#criticalCount").textContent = dashboard.summary.withBadSignal;
    document.querySelector("#attentionCount").textContent = dashboard.summary.badDevices;
    document.querySelector("#normalCount").textContent = dashboard.summary.attentionDevices;

    showListView();
    renderList();
  } catch (error) {
    table.innerHTML = "";
    detailPanel.innerHTML = `
      <div class="empty-state">
        <strong>Nao consegui carregar os dados.</strong>
        <span>Verifique se o arquivo data/mock-customers.json foi enviado junto com o site.</span>
      </div>
    `;
  } finally {
    setLoading(false);
  }
}

function buildDashboard(customers) {
  const rows = customers.map((customer) => ({
    ...customer,
    analysis: analyzeCustomerWifi(customer)
  }));

  rows.sort((a, b) => {
    const scoreDiff = b.analysis.score - a.analysis.score;
    if (scoreDiff !== 0) return scoreDiff;
    return a.analysis.worstRssi - b.analysis.worstRssi;
  });

  const summary = rows.reduce(
    (acc, row) => {
      acc.total += 1;
      if (row.analysis.badDevices > 0) acc.withBadSignal += 1;
      acc.badDevices += row.analysis.badDevices;
      acc.attentionDevices += row.analysis.attentionDevices;
      acc.goodDevices += row.analysis.goodDevices;
      return acc;
    },
    { total: 0, withBadSignal: 0, badDevices: 0, attentionDevices: 0, goodDevices: 0 }
  );

  return {
    generatedAt: new Date().toISOString(),
    summary,
    customers: rows
  };
}

function analyzeCustomerWifi(customer) {
  const devices = customer.devices || [];
  const analyzedDevices = devices.map((device) => analyzeWifiDevice(device));
  const badSignalDevices = analyzedDevices.filter((device) => device.levelKey === "critical");
  const badDevices = badSignalDevices.length;
  const attentionDevices = analyzedDevices.filter((device) => device.levelKey === "attention").length;
  const goodDevices = analyzedDevices.filter((device) => device.levelKey === "normal").length;
  const rssiValues = analyzedDevices.map((device) => device.avgRssiDbm).filter(Number.isFinite);
  const avgRssi = rssiValues.length
    ? Math.round(rssiValues.reduce((sum, value) => sum + value, 0) / rssiValues.length)
    : null;
  const worstRssi = rssiValues.length ? Math.min(...rssiValues) : 0;
  const worstRank = analyzedDevices.reduce((rank, device) => Math.min(rank, device.rank), 3);

  return {
    devices: analyzedDevices,
    badSignalDevices,
    badDevices,
    attentionDevices,
    goodDevices,
    score: badDevices,
    avgRssi,
    worstRssi,
    worstRank
  };
}

function analyzeWifiDevice(device) {
  const avgRssiDbm = Number(device.avgRssiDbm);
  let levelKey = "normal";
  let level = "Bom";
  let rank = 3;
  let description = "RSSI medio aceitavel";

  if (avgRssiDbm <= -75) {
    levelKey = "critical";
    level = "Ruim";
    rank = 1;
    description = "RSSI medio muito baixo";
  } else if (avgRssiDbm <= -67) {
    levelKey = "attention";
    level = "Atencao";
    rank = 2;
    description = "RSSI medio abaixo do ideal";
  }

  return {
    hostname: device.hostname,
    ssid: device.ssid,
    band: device.band,
    avgRssiDbm,
    channel: device.channel,
    levelKey,
    level,
    rank,
    description
  };
}

function renderList() {
  const customers = filteredCustomers();
  table.innerHTML = customers.map(renderCustomerRow).join("");

  table.querySelectorAll("tr[data-client-id]").forEach((row) => {
    row.addEventListener("click", () => {
      const customer = state.customers.find((item) => item.clientId === row.dataset.clientId);
      if (customer) showCustomerView(customer);
    });
  });

  const selected = customers.find((customer) => customer.clientId === state.selectedId) || customers[0];
  if (selected) {
    state.selectedId = selected.clientId;
    renderCustomerPreview(selected);
  } else {
    detailPanel.innerHTML = '<p class="empty">Nenhum cliente encontrado para o filtro atual.</p>';
  }
}

function filteredCustomers() {
  return state.customers.filter((customer) => {
    const hasBadSignal = customer.analysis.badDevices > 0;
    const matchesFilter =
      state.filter === "all" ||
      (state.filter === "bad" && hasBadSignal) ||
      (state.filter === "ok" && !hasBadSignal);
    const searchable = `${customer.name} ${customer.city} ${customer.acsId} ${customer.clientId}`.toLowerCase();
    const matchesQuery = !state.query || searchable.includes(state.query);
    return matchesFilter && matchesQuery;
  });
}

function renderCustomerRow(customer) {
  const selectedClass = customer.clientId === state.selectedId ? "selected" : "";
  const badDevices = customer.analysis.badDevices;
  const levelKey = badDevices > 0 ? "critical" : "normal";

  return `
    <tr class="${selectedClass}" data-client-id="${escapeHtml(customer.clientId)}">
      <td>
        <span class="client-name">${escapeHtml(customer.name)}</span>
        <span class="client-meta">${escapeHtml(customer.city)} | ${escapeHtml(customer.acsId)}</span>
      </td>
      <td>
        <strong class="score-number ${levelKey}">${badDevices}</strong>
      </td>
      <td>
        <span class="priority-cell">
          <span class="status-dot ${levelKey}" aria-hidden="true"></span>
          <span class="badge ${levelKey}">${badDevices} de ${customer.analysis.devices.length}</span>
        </span>
      </td>
      <td>${formatRssi(customer.analysis.worstRssi)}</td>
      <td>${formatRssi(customer.analysis.avgRssi)}</td>
      <td>${customer.analysis.devices.length}</td>
    </tr>
  `;
}

function renderCustomerPreview(customer) {
  const badDevices = customer.analysis.badSignalDevices;
  const levelKey = badDevices.length > 0 ? "critical" : "normal";
  const label = badDevices.length > 0 ? "Com sinal ruim" : "Sem sinal ruim";

  detailPanel.innerHTML = `
    <div class="detail-head">
      <div>
        <span class="badge ${levelKey}">${label}</span>
        <h2>${escapeHtml(customer.name)}</h2>
        <p class="muted">${escapeHtml(customer.phone)} | ${escapeHtml(customer.city)} | ${escapeHtml(customer.plan)}</p>
      </div>
    </div>

    <div class="stat-grid">
      ${renderStat("Score", customer.analysis.score)}
      ${renderStat("Dispositivos ruins", badDevices.length)}
      ${renderStat("Pior RSSI", formatRssi(customer.analysis.worstRssi))}
      ${renderStat("Total Wi-Fi", customer.analysis.devices.length)}
    </div>

    <h3>Proximo passo</h3>
    <ul class="detail-list">
      <li>Clique no cliente para abrir a tela com os dispositivos que estao realmente ruins.</li>
    </ul>
  `;
}

function showCustomerView(customer) {
  state.selectedId = customer.clientId;
  listToolbar.classList.add("hidden");
  listView.classList.add("hidden");
  customerView.classList.remove("hidden");

  const badDevices = customer.analysis.badSignalDevices;
  customerHead.innerHTML = `
    <div>
      <p class="eyebrow">Detalhe do cliente</p>
      <h2>${escapeHtml(customer.name)}</h2>
      <p class="muted">${escapeHtml(customer.phone)} | ${escapeHtml(customer.city)} | ${escapeHtml(customer.acsId)}</p>
    </div>
    <div class="customer-score">
      <span>Score</span>
      <strong>${customer.analysis.score}</strong>
      <small>${badDevices.length} dispositivo(s) ruins</small>
    </div>
  `;

  if (!badDevices.length) {
    badDevicesList.innerHTML = `
      <div class="empty-state">
        <strong>Nenhum dispositivo com sinal ruim.</strong>
        <span>Este cliente nao possui dispositivos com RSSI medio menor ou igual a -75 dBm.</span>
      </div>
    `;
    return;
  }

  badDevicesList.innerHTML = badDevices.map(renderBadDeviceCard).join("");
}

function showListView() {
  customerView.classList.add("hidden");
  listToolbar.classList.remove("hidden");
  listView.classList.remove("hidden");
}

function renderBadDeviceCard(device) {
  const quality = signalQuality(device.avgRssiDbm);

  return `
    <article class="bad-device-card">
      <div>
        <span class="badge critical">Ruim</span>
        <h3>${escapeHtml(device.hostname)}</h3>
        <p>${escapeHtml(device.description)}</p>
      </div>
      <div class="device-stats">
        ${renderStat("RSSI medio", `${device.avgRssiDbm} dBm`)}
        ${renderStat("Banda", device.band)}
        ${renderStat("SSID", device.ssid)}
        ${renderStat("Canal", device.channel || "-")}
      </div>
      <span class="score-bar critical"><span style="width: ${quality}%"></span></span>
    </article>
  `;
}

function renderStat(label, value) {
  return `
    <div class="stat">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function signalQuality(rssi) {
  return Math.max(8, Math.min(100, Math.round(((Number(rssi) + 90) / 55) * 100)));
}

function formatRssi(value) {
  return Number.isFinite(Number(value)) ? `${value} dBm` : "-";
}

function setLoading(isLoading) {
  refreshButton.disabled = isLoading;
  refreshButton.textContent = isLoading ? "Atualizando" : "Atualizar";
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
