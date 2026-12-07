/**
 * Enterprise ETL & Data Warehouse Observability Frontend
 */

let revenueChart = null;
let categoryChart = null;
let schedulerActive = false;

document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initButtons();
  initIngestionPortal();
  initCharts();
  fetchTelemetry();

  // Auto-refresh telemetry every 3 seconds
  setInterval(fetchTelemetry, 3000);
});

// -------------------------------------------------------------
// TAB SWITCHING
// -------------------------------------------------------------
function initTabs() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      tab.classList.add('active');
      const target = document.getElementById(tab.dataset.tab);
      if (target) target.classList.add('active');
    });
  });
}

function switchToTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-content').forEach(c => {
    c.classList.toggle('active', c.id === tabId);
  });
  const panel = document.querySelector('.panel');
  if (panel) panel.scrollIntoView({ behavior: 'smooth' });
}

// -------------------------------------------------------------
// BUTTON ACTIONS
// -------------------------------------------------------------
function initButtons() {
  const triggerRunBtn = document.getElementById('triggerRunBtn');
  const triggerDriftBtn = document.getElementById('triggerDriftBtn');
  const toggleSchedulerBtn = document.getElementById('toggleSchedulerBtn');
  const clearDlqBtn = document.getElementById('clearDlqBtn');
  const openIngestBtn = document.getElementById('openIngestBtn');

  if (openIngestBtn) {
    openIngestBtn.addEventListener('click', () => {
      switchToTab('tabIngest');
    });
  }

  // Trigger Manual Run
  triggerRunBtn.addEventListener('click', async () => {
    triggerRunBtn.disabled = true;
    triggerRunBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Running Pipeline...';

    try {
      const res = await fetch('/api/pipeline/run', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showNotification('Pipeline run completed successfully!', 'success');
      } else {
        showNotification('Pipeline failed: ' + (data.error || 'Unknown error'), 'error');
      }
    } catch (err) {
      showNotification('Network error triggering run', 'error');
    } finally {
      triggerRunBtn.disabled = false;
      triggerRunBtn.innerHTML = '<i class="fa-solid fa-play"></i> Trigger Pipeline Run';
      fetchTelemetry();
    }
  });

  // Test Schema Drift
  triggerDriftBtn.addEventListener('click', async () => {
    triggerDriftBtn.disabled = true;
    triggerDriftBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Ingesting Drift Batch...';

    try {
      const res = await fetch('/api/pipeline/run-drift', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showNotification('Schema drift batch safely ingested and alerts triggered!', 'warning');
      }
    } catch (err) {
      showNotification('Failed to test schema drift', 'error');
    } finally {
      triggerDriftBtn.disabled = false;
      triggerDriftBtn.innerHTML = '<i class="fa-solid fa-shuffle"></i> Test Schema Drift';
      fetchTelemetry();
    }
  });

  // Toggle Scheduler
  toggleSchedulerBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/scheduler/toggle', { method: 'POST' });
      const data = await res.json();
      updateSchedulerUI(data.scheduler);
    } catch (err) {
      console.error(err);
    }
  });

  // Clear DLQ
  clearDlqBtn.addEventListener('click', async () => {
    if (confirm('Are you sure you want to clear the Dead Letter Queue?')) {
      await fetch('/api/dlq/clear', { method: 'POST' });
      fetchTelemetry();
    }
  });
}

function updateSchedulerUI(sched) {
  schedulerActive = sched.isActive;
  const btn = document.getElementById('toggleSchedulerBtn');
  const text = document.getElementById('schedulerBtnText');

  if (sched.isActive) {
    btn.classList.remove('btn-secondary');
    btn.classList.add('btn-warning');
    text.textContent = `Scheduler: Running (${sched.intervalSeconds}s)`;
  } else {
    btn.classList.add('btn-secondary');
    btn.classList.remove('btn-warning');
    text.textContent = 'Enable Auto-Scheduler';
  }
}

// -------------------------------------------------------------
// CHARTS INITIALIZATION
// -------------------------------------------------------------
function initCharts() {
  const revCtx = document.getElementById('revenueTrendChart').getContext('2d');
  revenueChart = new Chart(revCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Daily Net Revenue ($)',
        data: [],
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        fill: true,
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#9ca3af' } }
      },
      scales: {
        x: { ticks: { color: '#6b7280' }, grid: { color: 'rgba(255,255,255,0.05)' } },
        y: { ticks: { color: '#6b7280' }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });

  const catCtx = document.getElementById('categoryChart').getContext('2d');
  categoryChart = new Chart(catCtx, {
    type: 'doughnut',
    data: {
      labels: [],
      datasets: [{
        data: [],
        backgroundColor: [
          '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#06b6d4', '#ec4899'
        ],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'right', labels: { color: '#9ca3af', font: { size: 11 } } }
      }
    }
  });
}

// -------------------------------------------------------------
// TELEMETRY FETCH & UI UPDATE
// -------------------------------------------------------------
async function fetchTelemetry() {
  try {
    const [statusRes, metricsRes, whRes, alertsRes, dlqRes, trendRes, catRes, custRes] = await Promise.all([
      fetch('/api/status').then(r => r.json()),
      fetch('/api/metrics').then(r => r.json()),
      fetch('/api/warehouse/stats').then(r => r.json()),
      fetch('/api/alerts').then(r => r.json()),
      fetch('/api/dlq').then(r => r.json()),
      fetch('/api/warehouse/revenue-trend').then(r => r.json()),
      fetch('/api/warehouse/category-performance').then(r => r.json()),
      fetch('/api/warehouse/top-customers').then(r => r.json())
    ]);

    // Update Status Pill
    const statusPill = document.getElementById('pipelineStatusPill');
    const statusDot = statusPill.querySelector('.status-dot');
    const statusText = document.getElementById('pipelineStatusText');

    if (statusRes.pipelineRunning) {
      statusDot.className = 'status-dot running';
      statusText.textContent = 'ETL Pipeline Running...';
    } else {
      statusDot.className = 'status-dot online';
      statusText.textContent = statusRes.scheduler.isActive
        ? `Scheduler Active (Next: ${formatTime(statusRes.scheduler.nextRun)})`
        : 'Pipeline Ready';
    }

    if (statusRes.scheduler) {
      updateSchedulerUI(statusRes.scheduler);
    }

    // Update KPI Metric Cards
    document.getElementById('valNetRevenue').textContent = `$${Number(whRes.netRevenue || 0).toLocaleString()}`;
    document.getElementById('valGrossDisc').textContent = `Gross: $${Number(whRes.grossRevenue || 0).toLocaleString()} | Discounts: $${Number(whRes.totalDiscount || 0).toLocaleString()}`;

    document.getElementById('valQualityScore').textContent = `${metricsRes.overallDataQualityScore || 100}%`;
    document.getElementById('valLoadedCount').textContent = `${whRes.factOrders || 0} fact orders verified`;

    const lastRun = metricsRes.recentHistory && metricsRes.recentHistory[0];
    const throughput = lastRun ? lastRun.throughputRps : 0;
    document.getElementById('valThroughput').textContent = `${throughput.toLocaleString()} rec/s`;
    document.getElementById('valAvgDuration').textContent = `Last Execution: ${metricsRes.lastRunDurationMs || 0} ms`;

    document.getElementById('valQuarantined').textContent = dlqRes.stats ? dlqRes.stats.totalQuarantined : 0;

    // Update Charts
    if (trendRes && trendRes.length > 0) {
      revenueChart.data.labels = trendRes.map(r => r.full_date.substring(5));
      revenueChart.data.datasets[0].data = trendRes.map(r => r.net_revenue);
      revenueChart.update();
    }

    if (catRes && catRes.length > 0) {
      categoryChart.data.labels = catRes.map(r => r.category);
      categoryChart.data.datasets[0].data = catRes.map(r => r.total_revenue);
      categoryChart.update();
    }

    // Update Tables
    renderHistoryTable(metricsRes.recentHistory || []);
    renderDlqTable(dlqRes.records || []);
    renderAlertsTable(alertsRes || []);
    renderCustomersTable(custRes || []);

    // Update Warehouse Schema Stats
    document.getElementById('statDimCustomers').textContent = `Rows: ${whRes.dimCustomers || 0}`;
    document.getElementById('statDimProducts').textContent = `Rows: ${whRes.dimProducts || 0}`;
    document.getElementById('statDimDate').textContent = `Rows: ${whRes.dimDate || 0}`;
    document.getElementById('statFactOrders').textContent = `Rows: ${whRes.factOrders || 0}`;

  } catch (err) {
    console.error('Failed to update telemetry:', err);
  }
}

function renderHistoryTable(history) {
  const tbody = document.getElementById('historyTableBody');
  if (history.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="text-center">No runs recorded yet.</td></tr>';
    return;
  }

  tbody.innerHTML = history.map(h => `
    <tr>
      <td><code>${h.runId.substring(0, 8)}</code></td>
      <td>${new Date(h.timestamp).toLocaleTimeString()}</td>
      <td><span class="badge ${h.status === 'SUCCESS' ? 'badge-green' : 'badge-red'}">${h.status}</span></td>
      <td>${h.recordsProcessed}</td>
      <td>${h.recordsLoaded}</td>
      <td>${h.recordsQuarantined > 0 ? `<span class="badge badge-yellow">${h.recordsQuarantined}</span>` : '0'}</td>
      <td>${h.durationMs} ms</td>
      <td>${h.throughputRps.toLocaleString()} rec/s</td>
      <td>${h.qualityScore}%</td>
      <td>${h.schemaDriftDetected ? '<span class="badge badge-purple">DRIFT DETECTED</span>' : 'Standard'}</td>
    </tr>
  `).join('');
}

function renderDlqTable(records) {
  const tbody = document.getElementById('dlqTableBody');
  if (records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No quarantined records found. Pipeline clean!</td></tr>';
    return;
  }

  tbody.innerHTML = records.slice(0, 15).map(r => `
    <tr>
      <td><code>${r.dlqId}</code></td>
      <td>${new Date(r.timestamp).toLocaleTimeString()}</td>
      <td><span class="badge badge-cyan">${r.source}</span></td>
      <td><code>${r.violatedRule}</code></td>
      <td class="text-red">${r.reason}</td>
      <td><pre class="raw-json">${JSON.stringify(r.rawRecord)}</pre></td>
    </tr>
  `).join('');
}

function renderAlertsTable(alerts) {
  const tbody = document.getElementById('alertsTableBody');
  if (alerts.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No active alerts. All systems healthy.</td></tr>';
    return;
  }

  tbody.innerHTML = alerts.slice(0, 15).map(a => {
    const sevBadge = a.severity === 'CRITICAL' ? 'badge-red' : (a.severity === 'WARNING' ? 'badge-yellow' : 'badge-cyan');
    return `
      <tr>
        <td><code>${a.id}</code></td>
        <td>${new Date(a.timestamp).toLocaleTimeString()}</td>
        <td><span class="badge ${sevBadge}">${a.severity}</span></td>
        <td><code>${a.code}</code></td>
        <td><strong>${a.title}</strong></td>
        <td><pre class="raw-json">${JSON.stringify(a.details || {})}</pre></td>
      </tr>
    `;
  }).join('');
}

function renderCustomersTable(customers) {
  const tbody = document.getElementById('customersTableBody');
  if (customers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center">No customer data.</td></tr>';
    return;
  }

  tbody.innerHTML = customers.map(c => `
    <tr>
      <td><code>${c.customer_id}</code></td>
      <td><strong>${c.name}</strong></td>
      <td><span class="badge badge-purple">${c.tier}</span></td>
      <td>${c.country}</td>
      <td>${c.total_orders}</td>
      <td><strong>$${Number(c.lifetime_value).toLocaleString()}</strong></td>
    </tr>
  `).join('');
}

function formatTime(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleTimeString();
}

function showNotification(msg, type = 'info') {
  console.log(`[${type.toUpperCase()}] ${msg}`);
}

// =============================================================
// DATA INGESTION PORTAL LOGIC
// =============================================================
function initIngestionPortal() {
  const editor = document.getElementById('ingestDataEditor');
  const sourceTypeSelect = document.getElementById('ingestSourceType');
  const dropzone = document.getElementById('fileDropzone');
  const fileInput = document.getElementById('ingestFileInput');
  const fileStatus = document.getElementById('fileUploadStatus');
  const editorStats = document.getElementById('editorStats');
  const submitBtn = document.getElementById('submitIngestBtn');
  const clearBtn = document.getElementById('clearEditorBtn');
  const resultCard = document.getElementById('ingestResultCard');
  const jumpToDlqBtn = document.getElementById('jumpToDlqBtn');
  const jumpToHistoryBtn = document.getElementById('jumpToHistoryBtn');

  if (!editor || !submitBtn) return;

  const todayStr = new Date().toISOString().split('T')[0];

  const PRESETS = {
    'valid-orders': JSON.stringify([
      {
        "order_id": `ORD-CUSTOM-${Date.now().toString().slice(-4)}-1`,
        "customer_id": "CUST-001",
        "product_id": "PROD-101",
        "order_date": todayStr,
        "quantity": 2,
        "unit_price": 1250.00,
        "discount": 0.10,
        "payment_method": "Credit Card"
      },
      {
        "order_id": `ORD-CUSTOM-${Date.now().toString().slice(-4)}-2`,
        "customer_id": "CUST-006",
        "product_id": "PROD-105",
        "order_date": todayStr,
        "quantity": 3,
        "unit_price": 2400.00,
        "discount": 0.05,
        "payment_method": "Invoice"
      }
    ], null, 2),

    'corrupt-orders': JSON.stringify([
      {
        "order_id": `ORD-ERR-${Date.now().toString().slice(-4)}-A`,
        "customer_id": "CUST-002",
        "product_id": "PROD-102",
        "order_date": todayStr,
        "quantity": -4,
        "unit_price": 850.00,
        "discount": 0.00
      },
      {
        "order_id": `ORD-ERR-${Date.now().toString().slice(-4)}-B`,
        "customer_id": "CUST-003",
        "product_id": "PROD-103",
        "order_date": "yesterday-invalid-date",
        "quantity": 1,
        "unit_price": -600.00,
        "discount": 2.50
      },
      {
        "order_id": `ORD-ERR-${Date.now().toString().slice(-4)}-C`,
        "customer_id": "",
        "product_id": "PROD-104",
        "order_date": todayStr,
        "quantity": 1,
        "unit_price": 450.00
      }
    ], null, 2),

    'drift-orders': JSON.stringify([
      {
        "order_id": `ORD-DRIFT-${Date.now().toString().slice(-4)}`,
        "customer_id": "CUST-007",
        "product_id": "PROD-106",
        "order_date": todayStr,
        "quantity": 5,
        "unit_price": 1800.00,
        "discount": 0.15,
        "payment_method": "Crypto",
        "affiliate_partner_id": "AFFIL-QUANTUM-2026",
        "custom_tax_code": "VAT-EU-SPECIAL",
        "crypto_wallet_hash": "0x98A...71F3"
      }
    ], null, 2),

    'csv-orders': `order_id,customer_id,product_id,order_date,quantity,unit_price,discount,payment_method
ORD-CSV-${Date.now().toString().slice(-4)}-1,CUST-001,PROD-101,${todayStr},3,1250,0.10,Credit Card
ORD-CSV-${Date.now().toString().slice(-4)}-2,CUST-004,PROD-104,${todayStr},6,450,0.05,Bank Transfer
ORD-CSV-${Date.now().toString().slice(-4)}-3,CUST-005,PROD-102,${todayStr},2,850,0,PayPal`,

    'new-customer': JSON.stringify([
      {
        "customer_id": `CUST-LIVE-${Date.now().toString().slice(-3)}`,
        "name": "Example Enterprise AI",
        "email": "procurement@example.com",
        "country": "USA",
        "tier": "Platinum",
        "loyalty_points": 3400,
        "created_at": todayStr
      }
    ], null, 2)
  };

  // Preset Buttons
  document.querySelectorAll('.chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const presetKey = btn.dataset.preset;
      if (PRESETS[presetKey]) {
        editor.value = PRESETS[presetKey];
        if (presetKey === 'new-customer') {
          sourceTypeSelect.value = 'customers';
        } else {
          sourceTypeSelect.value = 'orders';
        }
        updateEditorStats();
        if (fileStatus) fileStatus.textContent = `Loaded template: ${btn.textContent.trim()}`;
      }
    });
  });

  // Editor Input Counter
  editor.addEventListener('input', updateEditorStats);

  function updateEditorStats() {
    const text = editor.value.trim();
    if (!text) {
      editorStats.textContent = '0 records detected';
      editorStats.className = 'badge badge-purple';
      return;
    }
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        const j = JSON.parse(text);
        const count = Array.isArray(j) ? j.length : 1;
        editorStats.textContent = `${count} JSON record(s)`;
        editorStats.className = 'badge badge-green';
      } catch {
        editorStats.textContent = 'JSON syntax pending...';
        editorStats.className = 'badge badge-yellow';
      }
    } else {
      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      const rows = Math.max(0, lines.length - 1);
      editorStats.textContent = `${rows} CSV record(s)`;
      editorStats.className = 'badge badge-cyan';
    }
  }

  // Clear Button
  clearBtn.addEventListener('click', () => {
    editor.value = '';
    if (fileInput) fileInput.value = '';
    if (fileStatus) fileStatus.textContent = '';
    updateEditorStats();
    if (resultCard) resultCard.style.display = 'none';
  });

  // File Dropzone & Input
  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFileSelected(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        handleFileSelected(fileInput.files[0]);
      }
    });
  }

  function handleFileSelected(file) {
    fileStatus.textContent = `Reading ${file.name} (${(file.size / 1024).toFixed(1)} KB)...`;
    const reader = new FileReader();
    reader.onload = (e) => {
      editor.value = e.target.result;
      const lower = file.name.toLowerCase();
      if (lower.includes('cust')) {
        sourceTypeSelect.value = 'customers';
      } else if (lower.includes('prod')) {
        sourceTypeSelect.value = 'products';
      } else {
        sourceTypeSelect.value = 'orders';
      }
      fileStatus.textContent = `✓ Uploaded: ${file.name} (${file.size} bytes)`;
      updateEditorStats();
    };
    reader.onerror = () => {
      fileStatus.textContent = `❌ Error reading file: ${file.name}`;
    };
    reader.readAsText(file);
  }

  // Submit Ingest Button
  submitBtn.addEventListener('click', async () => {
    const rawContent = editor.value.trim();
    if (!rawContent) {
      alert('Please paste JSON/CSV data or choose a preset/file first.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Extracting & Ingesting into Pipeline...';

    try {
      const response = await fetch('/api/pipeline/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: sourceTypeSelect.value,
          content: rawContent
        })
      });

      const resData = await response.json();

      if (resData.success && resData.summary) {
        const s = resData.summary;
        resultCard.style.display = 'block';

        const statusPill = document.getElementById('resultStatusPill');
        if (s.status === 'SUCCESS') {
          statusPill.className = 'badge badge-green';
          statusPill.textContent = 'ETL PIPELINE SUCCESS';
        } else {
          statusPill.className = 'badge badge-red';
          statusPill.textContent = 'ETL RUN FAILED';
        }

        document.getElementById('resultTimestamp').textContent = new Date().toLocaleTimeString();
        document.getElementById('resExtracted').textContent = resData.recordsExtracted || s.recordsProcessed;
        document.getElementById('resLoaded').textContent = s.recordsLoaded;
        document.getElementById('resQuarantined').textContent = s.recordsQuarantined;
        document.getElementById('resDuration').textContent = `${s.durationMs} ms`;

        const driftEl = document.getElementById('resDrift');
        if (s.schemaDriftDetected) {
          driftEl.className = 'result-num text-yellow';
          driftEl.textContent = 'Drift Absorbed';
        } else {
          driftEl.className = 'result-num text-green';
          driftEl.textContent = 'Standard';
        }

        let summaryMsg = `Pipeline extracted ${resData.recordsExtracted} records: ${s.recordsLoaded} committed to warehouse tables in ${s.durationMs}ms.`;
        if (s.recordsQuarantined > 0) {
          summaryMsg += ` ⚠️ ${s.recordsQuarantined} non-conforming record(s) isolated into Dead Letter Queue (DLQ).`;
        }
        if (s.schemaDriftDetected) {
          summaryMsg += ` ⚡ Upstream schema drift detected and safely evolved.`;
        }

        document.getElementById('resultSummaryMsg').textContent = summaryMsg;

        // Auto-refresh telemetry & charts
        fetchTelemetry();

      } else {
        alert('Ingestion error: ' + (resData.error || 'Failed to process custom data'));
      }
    } catch (err) {
      alert('Network or server error during ingestion: ' + err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-bolt"></i> Extract & Ingest into Pipeline';
    }
  });

  // Jump Buttons
  if (jumpToDlqBtn) {
    jumpToDlqBtn.addEventListener('click', () => switchToTab('tabDlq'));
  }
  if (jumpToHistoryBtn) {
    jumpToHistoryBtn.addEventListener('click', () => switchToTab('tabHistory'));
  }
}
