let meterHistoryMeters = [];
let meterHistoryReadings = [];
let meterHistoryAdminReadings = [];

function normalizedMeterAccountNumber(value) {
    return String(value || '').trim().toLocaleLowerCase();
}

function meterAccountOptions() {
    const options = new Map();
    (Array.isArray(facilityCatalog) ? facilityCatalog : []).forEach(facility => {
        const number = String(facility.meterAccountNumber || '').trim();
        const key = normalizedMeterAccountNumber(number);
        if (key && !options.has(key)) options.set(key, number);
    });
    meterHistoryMeters.forEach(meter => {
        const key = normalizedMeterAccountNumber(meter.meterAccountNumber);
        if (key && !options.has(key)) options.set(key, meter.label || meter.meterAccountNumber);
    });
    meterHistoryReadings.forEach(reading => {
        const key = normalizedMeterAccountNumber(reading.meterAccountNumber);
        if (key && !options.has(key)) options.set(key, reading.meterAccountNumber);
    });
    return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1], 'en', {
        numeric: true,
        sensitivity: 'base'
    }));
}

function populateMeterAccountSelector(selector, previousSelection) {
    if (!selector) return;
    const options = meterAccountOptions();
    selector.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = options.length ? 'Select a meter/account number...' : 'No meter/account numbers configured';
    selector.appendChild(placeholder);
    options.forEach(([key, label]) => {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = label;
        selector.appendChild(option);
    });
    selector.disabled = options.length === 0;
    selector.value = options.some(([key]) => key === previousSelection)
        ? previousSelection
        : (options[0] ? options[0][0] : '');
}

function refreshMeterAccountSelectors() {
    const trend = document.getElementById('universityTrendMeterSelector');
    const history = document.getElementById('historicalMeterSelector');
    const trendSelection = trend ? trend.value : '';
    const historySelection = history ? history.value : '';
    populateMeterAccountSelector(trend, trendSelection);
    populateMeterAccountSelector(history, historySelection);
    updateUniversityTrendChart();
    updateUniversityMeterBreakdown();
    renderMeterHistory();
}

async function loadMeterHistory() {
    const result = await apiRequest('/api/meter-history');
    meterHistoryMeters = Array.isArray(result.meters) ? result.meters : [];
    meterHistoryReadings = Array.isArray(result.readings) ? result.readings : [];
    if (isAdministrator()) {
        const adminResult = await apiRequest('/api/admin/meter-history');
        meterHistoryAdminReadings = Array.isArray(adminResult.readings) ? adminResult.readings : [];
        renderAdminMeterHistoryQueue();
    }
    ['historyMonth', 'historyKwh', 'historyCost', 'addHistoricalEntryButton'].forEach(id => {
        const control = document.getElementById(id);
        if (control) control.disabled = isAdministrator();
    });
    refreshMeterAccountSelectors();
}

function renderMeterHistory() {
    const body = document.getElementById('historyBody');
    const selector = document.getElementById('historicalMeterSelector');
    if (!body || !selector) return;
    const meter = normalizedMeterAccountNumber(selector.value);
    const readings = meterHistoryReadings
        .filter(reading => normalizedMeterAccountNumber(reading.meterAccountNumber) === meter)
        .slice()
        .sort((a, b) => a.month.localeCompare(b.month));
    body.replaceChildren();
    if (!meter || !readings.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 5;
        cell.className = 'empty-state';
        cell.textContent = meter ? 'No historical bill data entered for this meter/account.' :
            'Select a meter/account number to view readings.';
        row.appendChild(cell);
        body.appendChild(row);
        return;
    }

    readings.forEach(reading => {
        const row = document.createElement('tr');
        const month = document.createElement('td');
        month.textContent = formatBillingMonth(reading.month);
        const kwh = document.createElement('td');
        kwh.textContent = Number(reading.kwh).toLocaleString('en-US');
        const cost = document.createElement('td');
        cost.textContent = `KES ${Number(reading.cost).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;
        const action = document.createElement('td');
        const status = document.createElement('td');
        status.textContent = reading.status === 'pending' ? 'Pending approval' : 'Approved';
        if (!isAdministrator() && reading.status === 'pending') {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'btn-delete';
            remove.textContent = 'Withdraw';
            remove.addEventListener('click', () => removeMeterHistoryEntry(reading));
            action.appendChild(remove);
        }
        row.append(month, kwh, cost, status, action);
        body.appendChild(row);
    });
}

async function addMeterHistoryEntry() {
    if (isAdministrator()) return;
    const meterAccountNumber = document.getElementById('historicalMeterSelector').value;
    const month = document.getElementById('historyMonth').value;
    const kwhInput = document.getElementById('historyKwh').value.trim();
    const costInput = document.getElementById('historyCost').value.trim();
    const kwh = Number(kwhInput);
    const cost = Number(costInput);
    if (!meterAccountNumber) {
        alert('Assign a meter/account number to a facility before adding historical data.');
        return;
    }
    if (!month || !kwhInput || !Number.isFinite(kwh) || kwh < 0 ||
        !costInput || !Number.isFinite(cost) || cost < 0) {
        alert('Enter a billing month, non-negative consumption, and non-negative bill amount.');
        return;
    }
    const alreadySubmitted = meterHistoryReadings.some(reading =>
        normalizedMeterAccountNumber(reading.meterAccountNumber) === meterAccountNumber &&
        reading.month === month
    );
    if (alreadySubmitted) {
        alert('Historical data for this meter/account and billing month has already been submitted.');
        return;
    }
    const button = document.getElementById('addHistoricalEntryButton');
    button.disabled = true;
    try {
        const { reading } = await apiRequest('/api/meter-history', {
            method: 'POST',
            body: JSON.stringify({ meterAccountNumber, month, kwh, cost })
        });
        meterHistoryReadings.push(reading);
        document.getElementById('historyMonth').value = '';
        document.getElementById('historyKwh').value = '';
        document.getElementById('historyCost').value = '';
        renderMeterHistory();
        updateUniversityTrendChart();
    } catch (error) {
        reportApiError(error);
    } finally {
        button.disabled = false;
    }
}

async function removeMeterHistoryEntry(reading) {
    if (isAdministrator()) return;
    try {
        await apiRequest(`/api/meter-history/${encodeURIComponent(reading.meterAccountNumber)}/${encodeURIComponent(reading.month)}`, {
            method: 'DELETE'
        });
        meterHistoryReadings = meterHistoryReadings.filter(item =>
            !(normalizedMeterAccountNumber(item.meterAccountNumber) ===
                normalizedMeterAccountNumber(reading.meterAccountNumber) && item.month === reading.month)
        );
        renderMeterHistory();
        updateUniversityTrendChart();
    } catch (error) {
        reportApiError(error);
    }
}

function renderAdminMeterHistoryQueue() {
    const queue = document.getElementById('adminMeterHistoryQueue');
    if (!queue) return;
    queue.replaceChildren();
    if (!isAdministrator()) return;

    const readings = meterHistoryAdminReadings.filter(reading =>
        activeHistoryView === 'pending'
            ? reading.status === 'pending'
            : reading.status === 'approved' || reading.status === 'rejected'
    );
    if (!readings.length) {
        const empty = document.createElement('p');
        empty.className = 'facility-hint';
        empty.textContent = activeHistoryView === 'pending'
            ? 'There are no historical readings awaiting approval.'
            : 'There are no reviewed historical readings.';
        queue.appendChild(empty);
        return;
    }

    readings.forEach(reading => {
        const card = document.createElement('article');
        card.className = 'submission-card';
        const heading = document.createElement('h5');
        heading.textContent = `${reading.meterAccountNumber} · ${formatBillingMonth(reading.month)} · ${reading.status.toUpperCase()}`;
        const details = document.createElement('p');
        details.className = 'facility-hint';
        const submitted = reading.submittedAt ? new Date(reading.submittedAt).toLocaleString() : 'unknown date';
        const reviewed = reading.reviewedBy
            ? ` · Reviewed by ${reading.reviewedBy}${reading.reviewedAt ? ` on ${new Date(reading.reviewedAt).toLocaleString()}` : ''}`
            : '';
        details.textContent = `${Number(reading.kwh).toLocaleString('en-US')} kWh · KES ${Number(reading.cost).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })} · Submitted by ${reading.submittedBy} on ${submitted}${reviewed}`;
        card.append(heading, details);
        if (reading.status === 'pending') {
            const actions = document.createElement('div');
            actions.className = 'action-row';
            const approve = document.createElement('button');
            approve.type = 'button';
            approve.className = 'btn-action';
            approve.textContent = 'Approve';
            approve.addEventListener('click', () => reviewMeterHistoryReading(reading, 'approve', approve));
            const reject = document.createElement('button');
            reject.type = 'button';
            reject.className = 'btn-delete';
            reject.textContent = 'Reject';
            reject.addEventListener('click', () => reviewMeterHistoryReading(reading, 'reject', reject));
            actions.append(approve, reject);
            card.appendChild(actions);
        }
        queue.appendChild(card);
    });
}

async function reviewMeterHistoryReading(reading, action, button) {
    if (!isAdministrator()) return;
    button.disabled = true;
    try {
        const result = await apiRequest(
            `/api/admin/meter-history/${encodeURIComponent(reading.meterAccountNumber)}/${encodeURIComponent(reading.month)}`,
            { method: 'PATCH', body: JSON.stringify({ action }) }
        );
        const index = meterHistoryAdminReadings.findIndex(item =>
            normalizedMeterAccountNumber(item.meterAccountNumber) ===
                normalizedMeterAccountNumber(result.reading.meterAccountNumber) &&
            item.month === result.reading.month
        );
        if (index >= 0) meterHistoryAdminReadings[index] = { ...meterHistoryAdminReadings[index], ...result.reading };
        renderAdminMeterHistoryQueue();
        await loadMeterHistory();
        updateUniversityTrendChart();
    } catch (error) {
        button.disabled = false;
        reportApiError(error);
    }
}
