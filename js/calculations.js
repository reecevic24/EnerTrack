function calculateAll() {
    const tariff = currentTariffRate();
    const emissionFactor = currentEmissionFactor();

    const totals = calculateInventoryTotals(inventory, tariff, emissionFactor);
    updateKPIs(totals.monthlyKwh, totals.monthlyCost, totals.monthlyCarbon, totals.activePowerKw, totals.reactiveKvar, totals.kva);
    renderInventoryTable();
    updateCharts();
    updateUniversitySummary();
}

function calculateInventoryTotals(items, tariff, emissionFactor) {
    const totals = {
        monthlyKwh: 0,
        monthlyCost: 0,
        monthlyCarbon: 0,
        activePowerWatts: 0,
        reactiveKvar: 0,
        kva: 0
    };
    items.forEach(item => {
        item.dailyKwh = (item.watts * item.qty * item.hours) / 1000;
        item.monthlyKwh = item.dailyKwh * 30;
        item.monthlyCost = item.monthlyKwh * tariff;
        item.monthlyCarbon = item.monthlyKwh * emissionFactor;

        const pf = (item.pf && item.pf > 0) ? item.pf : 1.0;
        item.activePowerKw = (item.watts * item.qty) / 1000;
        item.kva = item.activePowerKw / pf;
        item.kvar = Math.sqrt(Math.max(0, Math.pow(item.kva, 2) - Math.pow(item.activePowerKw, 2)));

        totals.monthlyKwh += item.monthlyKwh;
        totals.monthlyCost += item.monthlyCost;
        totals.monthlyCarbon += item.monthlyCarbon;
        totals.activePowerWatts += item.watts * item.qty;
        totals.reactiveKvar += item.kvar;
        totals.kva += item.kva;
    });
    totals.activePowerKw = totals.activePowerWatts / 1000;
    return totals;
}

function updateKPIs(kwh, cost, carbon, activeKw, reactiveKvar, kva) {
    document.getElementById('kpiKwh').textContent = `${kwh.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh`;
    document.getElementById('kpiCost').textContent = `KES ${cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    document.getElementById('kpiActivePower').textContent = `${activeKw.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kW`;
    document.getElementById('kpiCarbon').textContent = `${carbon.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg CO₂e`;
}

function getUniversityEnergySummary(tariffRate = DEFAULT_TARIFF_RATE) {
    const groupedAudits = new Map();
    const approvedSubmissions = sharedSubmissions.filter(record => record.status === 'approved');
    approvedSubmissions.forEach(record => {
        const summary = getUniversityAuditConsumption(record, tariffRate);
        const existing = groupedAudits.get(summary.label) ||
            { label: summary.label, items: 0, kwh: 0, cost: 0, carbon: 0 };
        existing.items += summary.items;
        existing.kwh += summary.kwh;
        existing.cost += summary.cost;
        existing.carbon += summary.carbon;
        groupedAudits.set(summary.label, existing);
    });

    const summaries = Array.from(groupedAudits.values()).sort((a, b) => a.label.localeCompare(b.label));
    const totals = summaries.reduce((sum, facility) => ({
        kwh: sum.kwh + facility.kwh,
        cost: sum.cost + facility.cost,
        carbon: sum.carbon + facility.carbon
    }), { kwh: 0, cost: 0, carbon: 0 });
    return { summaries, totals };
}

function getUniversityAuditConsumption(record, tariffRate) {
    const label = record.facilityId === 'Hostels' ? 'Hostels' : currentAuditLabel(record);
    const items = Array.isArray(record.inventory) ? record.inventory : [];
    const recordTariff = Number(record.tariffRate);
    const recordEmissionFactor = Number(record.emissionFactor);
    const totals = calculateInventoryTotals(
        items,
        Number.isFinite(tariffRate) && tariffRate > 0
            ? tariffRate
            : (Number.isFinite(recordTariff) && recordTariff > 0 ? recordTariff : DEFAULT_TARIFF_RATE),
        Number.isFinite(recordEmissionFactor) && recordEmissionFactor >= 0
            ? recordEmissionFactor
            : DEFAULT_EMISSION_FACTOR
    );
    return {
        label,
        items: items.length,
        kwh: totals.monthlyKwh,
        cost: totals.monthlyCost,
        carbon: totals.monthlyCarbon
    };
}

function getUniversityMeterBreakdownSummary(meterAccountNumber) {
    const meterKey = String(meterAccountNumber || '').trim().toLocaleLowerCase();
    if (!meterKey) {
        return {
            summaries: [],
            totals: { items: 0, kwh: 0, cost: 0, carbon: 0 }
        };
    }
    const summariesByLabel = new Map();
    const assignedAudits = new Set();
    const approvedAudits = sharedSubmissions.filter(record => record.status === 'approved');
    const facilities = (Array.isArray(facilityCatalog) ? facilityCatalog : [])
        .filter(facility => String(facility.meterAccountNumber || '').trim().toLocaleLowerCase() === meterKey);

    facilities.forEach(facility => {
        const facilityKeys = [facility.id, facility.name]
            .filter(value => value !== undefined && value !== null && String(value).trim())
            .map(value => String(value).trim().toLocaleLowerCase());
        const facilityAudits = approvedAudits.filter(record =>
            !assignedAudits.has(record) &&
            facilityKeys.includes(String(record.facilityId || '').trim().toLocaleLowerCase())
        );
        if (!facilityAudits.length) {
            const label = String(facility.name || facility.id || '').trim();
            if (label && !summariesByLabel.has(label)) {
                summariesByLabel.set(label, { label, items: 0, kwh: 0, cost: 0, carbon: 0 });
            }
            return;
        }

        facilityAudits.forEach(record => {
            assignedAudits.add(record);
            const summary = getUniversityAuditConsumption(record, DEFAULT_TARIFF_RATE);
            const existing = summariesByLabel.get(summary.label) ||
                { label: summary.label, items: 0, kwh: 0, cost: 0, carbon: 0 };
            existing.items += summary.items;
            existing.kwh += summary.kwh;
            existing.cost += summary.cost;
            existing.carbon += summary.carbon;
            summariesByLabel.set(summary.label, existing);
        });
    });

    const summaries = Array.from(summariesByLabel.values()).sort((a, b) => a.label.localeCompare(b.label));
    const totals = summaries.reduce((sum, facility) => ({
        items: sum.items + facility.items,
        kwh: sum.kwh + facility.kwh,
        cost: sum.cost + facility.cost,
        carbon: sum.carbon + facility.carbon
    }), { items: 0, kwh: 0, cost: 0, carbon: 0 });
    return { summaries, totals };
}

function updateUniversityMeterBreakdown() {
    const selector = document.getElementById('universityMeterBreakdownSelector');
    const tbody = document.getElementById('universityMeterFacilityBody');
    const tfoot = document.getElementById('universityMeterFacilityTotal');
    if (!selector || !tbody || !tfoot) return;

    const previousSelection = selector.value;
    const meters = meterAccountOptions();
    selector.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = meters.length
        ? 'Select a meter/account number...'
        : 'No meter/account numbers configured';
    selector.appendChild(placeholder);
    meters.forEach(([key, label]) => {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = label;
        selector.appendChild(option);
    });
    selector.disabled = meters.length === 0;
    selector.value = meters.some(([key]) => key === previousSelection)
        ? previousSelection
        : (meters[0] ? meters[0][0] : '');

    const format = value => value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    const summary = getUniversityMeterBreakdownSummary(selector.value);
    tbody.replaceChildren();
    if (!summary.summaries.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 4;
        cell.className = 'empty-state';
        cell.textContent = selector.value
            ? 'No facilities are associated with this meter/account number.'
            : 'Select a meter/account number to view facilities.';
        row.appendChild(cell);
        tbody.appendChild(row);
    } else {
        summary.summaries.forEach(facility => {
            const row = document.createElement('tr');
            [
                facility.label,
                String(facility.items),
                `${format(facility.kwh)} kWh`,
                `KES ${format(facility.cost)}`
            ].forEach(value => {
                const cell = document.createElement('td');
                cell.textContent = value;
                row.appendChild(cell);
            });
            tbody.appendChild(row);
        });
    }

    tfoot.replaceChildren();
    const totalRow = document.createElement('tr');
    [
        'Selected meter total',
        String(summary.totals.items),
        `${format(summary.totals.kwh)} kWh`,
        `KES ${format(summary.totals.cost)}`
    ].forEach(value => {
        const cell = document.createElement('th');
        cell.scope = 'row';
        cell.textContent = value;
        totalRow.appendChild(cell);
    });
    tfoot.appendChild(totalRow);
}

function updateUniversitySummary() {
    const { summaries, totals } = getUniversityEnergySummary();
    const auditedCount = summaries.filter(facility => facility.items > 0).length;
    const format = value => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    document.getElementById('universityKwh').textContent = `${format(totals.kwh)} kWh`;
    document.getElementById('universityCost').textContent = `KES ${format(totals.cost)}`;
    document.getElementById('universityCarbon').textContent = `${format(totals.carbon)} kg CO₂e`;
    document.getElementById('dashboardUniversityKwh').textContent = `${format(totals.kwh)} kWh`;
    document.getElementById('dashboardUniversityCost').textContent = `KES ${format(totals.cost)}`;
    const dashboardFacilityCount = document.getElementById('dashboardFacilityCount');
    dashboardFacilityCount.closest('.box').hidden = false;
    if (!currentUser || currentUser.role === 'admin') {
        dashboardFacilityCount.textContent = String(auditedCount);
    }
    const dashboardAuditCountLabel = document.getElementById('dashboardAuditCountLabel');
    if (dashboardAuditCountLabel) {
        dashboardAuditCountLabel.textContent =
            currentUser && currentUser.role !== 'admin' ? 'My submitted audits' : 'Facility audits';
    }

    const tbody = document.getElementById('universityFacilityBody');
    tbody.innerHTML = '';
    summaries.forEach(facility => {
        const row = document.createElement('tr');
        [facility.label, facility.items, `${format(facility.kwh)} kWh`, `KES ${format(facility.cost)}`].forEach(value => {
            const cell = document.createElement('td');
            cell.textContent = value;
            row.appendChild(cell);
        });
        tbody.appendChild(row);
    });
    if (!summaries.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 4;
        cell.className = 'empty-state';
        cell.textContent = 'No facility audit data yet.';
        row.appendChild(cell);
        tbody.appendChild(row);
    }

    const canvas = document.getElementById('universityChart');
    if (universityChartInstance) universityChartInstance.destroy();
    if (canvas && typeof Chart !== 'undefined') {
        canvas.style.display = 'block';
        const fallback = canvas.parentElement.querySelector('.chart-unavailable');
        if (fallback) fallback.remove();
        universityChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: summaries.map(facility => facility.label),
                datasets: [{
                    label: 'Monthly Energy (kWh)',
                    data: summaries.map(facility => facility.kwh),
                    backgroundColor: '#04e617',
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { color: '#a0aec0' }, grid: { display: false } },
                    y: { ticks: { color: '#a0aec0' }, grid: { color: '#2d3748' } }
                }
            }
        });
    } else if (canvas) {
        showChartUnavailable(canvas);
    }
    updateUniversityTrendChart();
    updateUniversityMeterBreakdown();
}

function updateUniversityTrendChart() {
    const selector = document.getElementById('universityTrendMeterSelector');
    const canvas = document.getElementById('universityTrendChart');
    if (!selector || !canvas) return;

    const approvedAudits = sharedSubmissions.filter(record => record.status === 'approved');
    const meterOptions = new Map();
    (Array.isArray(facilityCatalog) ? facilityCatalog : []).forEach(facility => {
        const label = String(facility.meterAccountNumber || '').trim();
        const key = label.toLocaleLowerCase();
        if (key && !meterOptions.has(key)) meterOptions.set(key, label);
    });
    (Array.isArray(meterHistoryReadings) ? meterHistoryReadings : []).forEach(reading => {
        const label = String(reading.meterAccountNumber || '').trim();
        const key = label.toLocaleLowerCase();
        if (key && !meterOptions.has(key)) meterOptions.set(key, label);
    });
    const meters = Array.from(meterOptions.entries())
        .sort((a, b) => a[1].localeCompare(b[1], 'en', { numeric: true, sensitivity: 'base' }));
    const previousSelection = selector.value;
    selector.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = meters.length ? 'Select a meter/account number...' : 'No meter/account numbers configured';
    selector.appendChild(placeholder);
    meters.forEach(([key, label]) => {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = label;
        selector.appendChild(option);
    });
    selector.disabled = meters.length === 0;
    selector.value = meters.some(([key]) => key === previousSelection)
        ? previousSelection
        : (meters[0] ? meters[0][0] : '');

    if (universityTrendChartInstance) {
        universityTrendChartInstance.destroy();
        universityTrendChartInstance = null;
    }
    if (!selector.value) {
        canvas.style.display = 'none';
        let emptyState = canvas.parentElement.querySelector('.chart-unavailable');
        if (!emptyState) {
            emptyState = document.createElement('p');
            emptyState.className = 'chart-unavailable';
            canvas.parentElement.appendChild(emptyState);
        }
        emptyState.textContent = 'No meter/account numbers are available yet.';
        return;
    }
    if (typeof Chart === 'undefined') {
        showChartUnavailable(canvas);
        return;
    }
    canvas.style.display = 'block';
    const fallback = canvas.parentElement.querySelector('.chart-unavailable');
    if (fallback) fallback.remove();

    const selectedAudits = approvedAudits.filter(record => {
        const facility = (Array.isArray(facilityCatalog) ? facilityCatalog : []).find(item =>
            String(item.id || item.name).toLocaleLowerCase() === String(record.facilityId).toLocaleLowerCase()
        );
        return facility && String(facility.meterAccountNumber || '').trim().toLocaleLowerCase() === selector.value;
    });
    const historicalByMonth = new Map();
    let currentKwh = 0;
    (Array.isArray(meterHistoryReadings) ? meterHistoryReadings : [])
        .filter(entry => entry.status === 'approved' &&
            String(entry.meterAccountNumber || '').trim().toLocaleLowerCase() === selector.value)
        .forEach(entry => {
            const value = Number(entry.kwh);
            if (!entry.month || !Number.isFinite(value)) return;
            historicalByMonth.set(entry.month, value);
        });
    selectedAudits.forEach(record => {
        const items = Array.isArray(record.inventory) ? record.inventory : [];
        currentKwh += calculateInventoryTotals(items, 1, 0).monthlyKwh;
    });

    const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyTotals = Array.from({ length: 12 }, () => ({ kwh: 0, count: 0 }));
    historicalByMonth.forEach((kwh, month) => {
        const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
        if (!match) return;
        const monthlyTotal = monthlyTotals[Number(match[2]) - 1];
        monthlyTotal.kwh += kwh;
        monthlyTotal.count += 1;
    });
    const historicalValues = monthlyTotals.map(month =>
        month.count ? month.kwh / month.count : null
    );
    const currentValues = labels.map(() => currentKwh);
    universityTrendChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Historical meter usage (kWh)',
                    data: historicalValues,
                    borderColor: '#04e617',
                    backgroundColor: 'rgba(4, 230, 23, 0.15)',
                    pointRadius: 4,
                    tension: 0.25
                },
                {
                    label: 'Current equipment estimate (kWh/month)',
                    data: currentValues,
                    borderColor: '#ffbb00',
                    backgroundColor: '#ffbb00',
                    pointRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: { legend: { labels: { color: '#cbd5e1' } } },
            scales: {
                x: { ticks: { color: '#a0aec0' }, grid: { display: false } },
                y: {
                    beginAtZero: true,
                    title: { display: true, text: 'Energy (kWh)', color: '#a0aec0' },
                    ticks: { color: '#a0aec0' },
                    grid: { color: '#2d3748' }
                }
            }
        }
    });
}

async function loadPersonalDashboard() {
    if (!currentUser) return;
    const facilityCount = document.getElementById('dashboardFacilityCount');
    const auditCount = document.getElementById('dashboardAuditCount');
    if (!facilityCount && !auditCount) return;
    try {
        const { personal, totals } = await apiRequest('/api/dashboard');
        if (facilityCount) {
            facilityCount.textContent = String(totals.facilitiesAudited);
        }
        if (!auditCount) return;
        const submittedAuditCount = sharedSubmissions.filter(item =>
            normalizeEmail(item.auditorEmail) === normalizeEmail(currentUser.email) &&
            item.status !== 'draft'
        ).length;
        auditCount.textContent =
            String(isAdministrator() ? personal.totals.auditCount : submittedAuditCount);

        const recentContainer = document.getElementById('dashboardRecentAudits');
        recentContainer.innerHTML = '';
        if (!personal.recentAudits.length) {
            recentContainer.textContent = 'No facility audits yet.';
        } else {
            personal.recentAudits.forEach(audit => {
                const row = document.createElement('div');
                row.className = 'submission-card';
                row.textContent = `${audit.label} · ${audit.status} · ${new Date(audit.updatedAt).toLocaleString()}`;
                recentContainer.appendChild(row);
            });
        }

        const reportsContainer = document.getElementById('dashboardReports');
        reportsContainer.innerHTML = '';
        const reports = personal.reports.filter(audit => audit.reportGenerated);
        if (!reports.length) {
            reportsContainer.textContent = 'No reports generated yet.';
            return;
        }
        reports.forEach(audit => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-action';
            button.textContent = `Download ${audit.label} report`;
            button.addEventListener('click', () => downloadDashboardReport(audit.id, audit.label));
            reportsContainer.appendChild(button);
        });
    } catch (error) {
        reportApiError(error);
    }
}

async function downloadDashboardReport(auditId, label) {
    try {
        const response = await fetch(
            `${API_BASE}/api/audits/${encodeURIComponent(auditId)}/report.pdf`,
            { credentials: 'include' }
        );
        if (!response.ok) {
            let message = `Request failed (${response.status}).`;
            try {
                const body = await response.json();
                if (body.error) message = body.error;
            } catch {}
            throw new Error(message);
        }
        const downloadUrl = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `${label.replace(/[^a-z0-9_-]+/gi, '-')}-audit-report.pdf`;
        link.click();
        URL.revokeObjectURL(downloadUrl);
    } catch (error) {
        reportApiError(error);
    }
}
