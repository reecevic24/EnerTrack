'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repositoryRoot = path.resolve(__dirname, '..');

function createReportContext() {
    const reportOptions = [];
    const nodes = {
        reportFacilitySelector: {
            _value: '__all_facilities__',
            options: reportOptions,
            set innerHTML(value) {
                if (value === '') this.options.length = 0;
            },
            get innerHTML() {
                return '';
            },
            set value(value) {
                this._value = value;
            },
            get value() {
                return this._value;
            },
            appendChild(option) {
                this.options.push(option);
            }
        },
        facilitySelector: { value: '' },
        auditorFacilitySelector: { value: '' },
        printFacilitySelector: { value: '' },
        hostelName: { value: '' },
        hostelNameGroup: { style: {} },
        generateAuditReportButton: { disabled: false },
        aiReportContent: { textContent: '' },
        reportPhotoGallery: {
            innerHTML: '',
            children: [],
            appendChild(child) {
                this.children.push(child);
            }
        }
    };
    const document = {
        getElementById(id) {
            return nodes[id];
        },
        createElement(tagName) {
            return { tagName, append() {} };
        }
    };
    const context = {
        document,
        alert(message) {
            throw new Error(message);
        },
        selectedFacility: '',
        selectedHostelName: '',
        ADD_HOSTEL_OPTION: '__add_hostel__',
        ADD_FACILITY_OPTION: '__add_facility__',
        currentUser: null,
        facilityNames: ['Library', 'Hostels', 'Annex'],
        createDefaultEnergySettings() {
            return { tariffRate: 12, emissionFactor: 0.05 };
        },
        DEFAULT_TARIFF_RATE: 12,
        DEFAULT_EMISSION_FACTOR: 0.05,
        currentTariffRate: () => 12,
        currentEmissionFactor: () => 0.05,
        getUniversityEnergySummary: () => ({
            summaries: [],
            totals: { kwh: 90, cost: 1200, carbon: 4.5 }
        }),
        audits: [
            {
                id: 'library-audit',
                key: 'Library',
                facilityId: 'Library',
                status: 'approved',
                auditorName: 'Auditor One',
                facilityInfo: { authorName: 'Auditor One' },
                energySettings: { tariffRate: 10, emissionFactor: 0.1 },
                inventory: [{ category: 'Lighting', name: 'LED', watts: 100, qty: 2, hours: 10 }],
                historicalData: [],
                photos: [],
                recommendations: ['Replace remaining fluorescent lamps.']
            },
            {
                id: 'hostel-audit',
                key: 'Hostels:hostel a',
                facilityId: 'Hostels',
                hostelName: 'Hostel A',
                auditorName: 'Auditor Two',
                energySettings: { tariffRate: 20, emissionFactor: 0.05 },
                inventory: [{ category: 'Fans', name: 'Ceiling fan', watts: 200, qty: 1, hours: 5 }],
                historicalData: [],
                photos: [],
                recommendations: []
            }
        ],
        calculateInventoryTotals(items, tariff, emissionFactor) {
            const totals = { monthlyKwh: 0, monthlyCost: 0, monthlyCarbon: 0, activePowerKw: 0 };
            items.forEach(item => {
                item.monthlyKwh = item.watts * item.qty * item.hours * 30 / 1000;
                item.monthlyCost = item.monthlyKwh * tariff;
                item.monthlyCarbon = item.monthlyKwh * emissionFactor;
                totals.monthlyKwh += item.monthlyKwh;
                totals.monthlyCost += item.monthlyCost;
                totals.monthlyCarbon += item.monthlyCarbon;
                totals.activePowerKw += item.watts * item.qty / 1000;
            });
            return totals;
        }
    };
    context.isAdministrator = () => !!context.currentUser && context.currentUser.role === 'admin';
    vm.createContext(context);
    for (const file of ['js/audits.js', 'js/audit-evidence.js', 'js/audit-report.js']) {
        vm.runInContext(fs.readFileSync(path.join(repositoryRoot, file), 'utf8'), context, { filename: file });
    }
    return { context, nodes };
}

test('all-facilities report shows university totals without auditor or facility details', () => {
    const { context, nodes } = createReportContext();

    context.generateAuditReport();

    assert.match(nodes.aiReportContent.textContent, /GROSS CAMPUS UNIVERSITY ENERGY REPORT/);
    assert.match(nodes.aiReportContent.textContent, /Energy consumption: 90\.00 kWh/);
    assert.match(nodes.aiReportContent.textContent, /Energy cost: KES 1,200\.00/);
    assert.match(nodes.aiReportContent.textContent, /Carbon emissions: 4\.50 kg CO₂e/);
    assert.doesNotMatch(nodes.aiReportContent.textContent, /Auditor|Library|Hostel A|RECOMMENDATIONS/i);
    assert.equal(nodes.reportPhotoGallery.innerHTML, '');
});

test('report page provides a facility selector and a print-facility selector', () => {
    const html = fs.readFileSync(path.join(repositoryRoot, 'index.html'), 'utf8');

    assert.match(html, /id="reportFacilitySelector"/);
    assert.match(html, /id="generateAuditReportButton"/);
    assert.match(html, /id="printFacilitySelector"/);
    assert.match(html, /id="printHeaderUserLabel">Auditor/);
});

test('meter usage trend combines approved facilities assigned to the same meter', () => {
    const options = [];
    const selector = {
        _value: '',
        options,
        disabled: false,
        set innerHTML(value) {
            if (value === '') options.length = 0;
        },
        set value(value) { this._value = value; },
        get value() { return this._value; },
        appendChild(option) { options.push(option); }
    };
    const canvas = {
        style: {},
        parentElement: { querySelector: () => null },
        getContext: () => ({})
    };
    let chartConfig;
    class Chart {
        constructor(_context, config) { chartConfig = config; }
        destroy() {}
    }
    const context = {
        document: {
            getElementById(id) {
                if (id === 'universityTrendMeterSelector') return selector;
                if (id === 'universityTrendChart') return canvas;
                return null;
            },
            createElement: () => ({})
        },
        facilityCatalog: [
            { id: 'Library', name: 'Library', meterAccountNumber: 'MTR-001' },
            { id: 'Science Block', name: 'Science Block', meterAccountNumber: 'mtr-001' },
            { id: 'Unmetered Facility', name: 'Unmetered Facility', meterAccountNumber: '' }
        ],
        meterHistoryReadings: [
            { meterAccountNumber: 'mtr-001', month: '2026-10', kwh: 125, status: 'approved' },
            { meterAccountNumber: 'mtr-001', month: '2026-09', kwh: 80, status: 'approved' },
            { meterAccountNumber: 'mtr-001', month: '2025-09', kwh: 60, status: 'approved' },
            { meterAccountNumber: 'mtr-001', month: '2026-10', kwh: 500, status: 'pending' }
        ],
        sharedSubmissions: [
            {
                status: 'approved',
                facilityId: 'Library',
                inventory: [{ watts: 100, qty: 1, hours: 10 }]
            },
            {
                status: 'approved',
                facilityId: 'Science Block',
                inventory: [{ watts: 50, qty: 1, hours: 8 }]
            },
            {
                status: 'pending',
                facilityId: 'Unmetered Facility',
                inventory: [{ watts: 1000, qty: 1, hours: 10 }]
            }
        ],
        universityTrendChartInstance: null,
        currentAuditLabel: record => record.facilityId,
        calculateInventoryTotals(items) {
            return {
                monthlyKwh: items.reduce((sum, item) => sum + item.watts * item.qty * item.hours * 30 / 1000, 0)
            };
        },
        Chart
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(repositoryRoot, 'js/calculations.js'), 'utf8'), context);

    context.updateUniversityTrendChart();

    assert.deepEqual(options.map(option => option.value), ['', 'mtr-001']);
    assert.equal(chartConfig.type, 'line');
    assert.deepEqual(Array.from(chartConfig.data.labels), [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ]);
    assert.deepEqual(Array.from(chartConfig.data.datasets[0].data), [
        null, null, null, null, null, null, null, null, 70, 125, null, null
    ]);
    assert.deepEqual(Array.from(chartConfig.data.datasets[1].data), Array(12).fill(42));
});

test('university meter breakdown lists assigned facilities and totals approved usage', () => {
    const makeContainer = () => ({
        children: [],
        replaceChildren(...children) { this.children = children; },
        appendChild(child) { this.children.push(child); }
    });
    const selector = {
        value: 'mtr-002',
        disabled: false,
        ...makeContainer()
    };
    const nodes = {
        universityMeterBreakdownSelector: selector,
        universityMeterFacilityBody: makeContainer(),
        universityMeterFacilityTotal: makeContainer()
    };
    const context = {
        document: {
            getElementById(id) { return nodes[id] || null; },
            createElement() {
                return {
                    children: [],
                    appendChild(child) { this.children.push(child); }
                };
            }
        },
        facilityCatalog: [
            { id: 'Library', name: 'Library', meterAccountNumber: 'MTR-002' },
            { id: 'Science Block', name: 'Science Block', meterAccountNumber: 'mtr-002' },
            { id: 'New Facility', name: 'New Facility', meterAccountNumber: 'MTR-002' },
            { id: 'Other Facility', name: 'Other Facility', meterAccountNumber: 'MTR-003' }
        ],
        meterHistoryMeters: [],
        meterHistoryReadings: [],
        sharedSubmissions: [
            {
                status: 'approved',
                facilityId: 'Library',
                tariffRate: 10,
                emissionFactor: 0.1,
                inventory: [{ watts: 100, qty: 1, hours: 10 }]
            },
            {
                status: 'approved',
                facilityId: 'Science Block',
                tariffRate: 20,
                emissionFactor: 0.1,
                inventory: [{ watts: 50, qty: 1, hours: 8 }]
            },
            {
                status: 'pending',
                facilityId: 'Other Facility',
                inventory: [{ watts: 1000, qty: 1, hours: 10 }]
            }
        ],
        currentAuditLabel: record => record.facilityId,
        DEFAULT_TARIFF_RATE: 25,
        DEFAULT_EMISSION_FACTOR: 0.05,
        meterAccountOptions() {
            return [['mtr-002', 'MTR-002'], ['mtr-003', 'MTR-003']];
        },
        calculateInventoryTotals(items, tariff, emissionFactor) {
            return items.reduce((totals, item) => {
                const monthlyKwh = item.watts * item.qty * item.hours * 30 / 1000;
                totals.monthlyKwh += monthlyKwh;
                totals.monthlyCost += monthlyKwh * tariff;
                totals.monthlyCarbon += monthlyKwh * emissionFactor;
                return totals;
            }, { monthlyKwh: 0, monthlyCost: 0, monthlyCarbon: 0 });
        }
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(repositoryRoot, 'js/calculations.js'), 'utf8'), context);

    context.updateUniversityMeterBreakdown();

    assert.deepEqual(
        Array.from(nodes.universityMeterFacilityBody.children, row =>
            row.children.map(cell => cell.textContent)
        ),
        [
            ['Library', '1', '30.00 kWh', 'KES 750.00'],
            ['New Facility', '0', '0.00 kWh', 'KES 0.00'],
            ['Science Block', '1', '12.00 kWh', 'KES 300.00']
        ]
    );
    assert.deepEqual(
        nodes.universityMeterFacilityTotal.children[0].children.map(cell => cell.textContent),
        ['Selected meter total', '2', '42.00 kWh', 'KES 1,050.00']
    );
});

test('university consumption applies the standard tariff to approved audits', () => {
    const audit = {
        status: 'approved',
        facilityId: 'Old Block',
        tariffRate: 10,
        emissionFactor: 0.1,
        inventory: [{ watts: 100, qty: 2, hours: 10 }]
    };
    const context = {
        facilityNames: ['Old Block', 'Deleted Facility', 'Facility Without An Audit'],
        sharedSubmissions: [
            audit,
            {
                status: 'pending',
                facilityId: 'Pending Facility',
                inventory: [{ watts: 1000, qty: 1, hours: 10 }]
            }
        ],
        currentAuditLabel: record => record.facilityId,
        DEFAULT_TARIFF_RATE: 25,
        DEFAULT_EMISSION_FACTOR: 0.05
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(repositoryRoot, 'js/calculations.js'), 'utf8'), context);

    let summary = context.getUniversityEnergySummary();
    assert.deepEqual(Array.from(summary.summaries, item => item.label), ['Old Block']);
    assert.equal(summary.summaries[0].kwh, 60);
    assert.equal(summary.summaries[0].cost, 1500);
    assert.equal(summary.summaries[0].carbon, 6);

    audit.facilityId = 'Renamed Block';
    summary = context.getUniversityEnergySummary();
    assert.deepEqual(Array.from(summary.summaries, item => item.label), ['Renamed Block']);

    context.sharedSubmissions = [];
    summary = context.getUniversityEnergySummary();
    assert.deepEqual(Array.from(summary.summaries), []);
    assert.deepEqual(
        [summary.totals.kwh, summary.totals.cost, summary.totals.carbon],
        [0, 0, 0]
    );
});

test('audit entry offers facility selection and creation alongside the facility trend chart', () => {
    const html = fs.readFileSync(path.join(repositoryRoot, 'index.html'), 'utf8');

    assert.match(html, /<label for="auditorFacilitySelector">Select facility<\/label>/);
    assert.match(html, /id="newFacilityNameInput" maxlength="120"/);
    assert.match(html, /onclick="saveNewFacility\(\)">Save facility and continue/);
    assert.match(html, /id="universityTrendMeterSelector"/);
    assert.match(html, /id="universityMeterBreakdownSelector"/);
    assert.match(html, /id="universityMeterFacilityTotal"/);
    assert.match(html, /id="historicalMeterSelector"/);
    assert.match(html, /id="facilityMeterAccountNumber"/);
    assert.match(html, /id="universityTrendChart"/);
    assert.match(html, /Consumption by Facility<\/h4>/);
    assert.doesNotMatch(html, /Sub-Meters/);
    assert.match(html, /id="tariffRate" value="25\.00"/);
});

test('university breakdown print header shows the print date instead of the auditor name', async () => {
    const callbacks = {};
    const nodes = {
        printHeaderUserLabel: { textContent: 'Auditor' },
        printHeaderUserName: { textContent: 'Auditor One' }
    };
    const bodyClasses = new Set();
    const context = {
        document: {
            body: {
                classList: {
                    add(className) { bodyClasses.add(className); },
                    remove(className) { bodyClasses.delete(className); }
                }
            },
            getElementById(id) { return nodes[id] || null; }
        },
        window: {
            addEventListener(eventName, callback) { callbacks[eventName] = callback; },
            print() {}
        },
        requestAnimationFrame(callback) { callback(); },
        updateUniversitySummary() {}
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(repositoryRoot, 'js/ui.js'), 'utf8'), context);

    await context.downloadUniversityBreakdown();

    assert.equal(nodes.printHeaderUserLabel.textContent, 'Date of print');
    assert.equal(nodes.printHeaderUserName.textContent, new Date().toLocaleDateString());
    assert.equal(bodyClasses.has('print-university-breakdown'), true);

    callbacks.afterprint();

    assert.equal(nodes.printHeaderUserLabel.textContent, 'Auditor');
    assert.equal(nodes.printHeaderUserName.textContent, 'Auditor One');
    assert.equal(bodyClasses.has('print-university-breakdown'), false);
});

test('admin report printing hides saved inventory and the approval button only for print', () => {
    const callbacks = {};
    const bodyClasses = new Set();
    const document = {
        body: {
            classList: {
                add(className) { bodyClasses.add(className); },
                remove(className) { bodyClasses.delete(className); }
            }
        },
        getElementById(id) {
            if (id === 'authorName') return { value: '' };
            if (id === 'printHeaderUserName') return { textContent: '' };
            return null;
        }
    };
    const context = {
        currentUser: { role: 'admin', name: 'Admin User' },
        document,
        window: {
            addEventListener(eventName, callback) { callbacks[eventName] = callback; },
            print() {}
        },
        updateFacilityLabels() {}
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(repositoryRoot, 'js/ui.js'), 'utf8'), context);

    context.handlePrintReport();

    assert.equal(bodyClasses.has('admin-print-report'), true);
    callbacks.afterprint();
    assert.equal(bodyClasses.has('admin-print-report'), false);

    const html = fs.readFileSync(path.join(repositoryRoot, 'index.html'), 'utf8');
    const styles = fs.readFileSync(path.join(repositoryRoot, 'css/components.css'), 'utf8');
    assert.match(html, /<!-- EQUIPMENT AUDIT INVENTORY LIST -->\s*<section id="auditEquipmentInventoryPanel"/);
    assert.match(styles, /#submitAuditForApprovalButton,\s*th:last-child/);
    assert.match(styles, /body\.admin-print-report #auditEquipmentInventoryPanel\s*\{\s*display: none !important;/);
    assert.doesNotMatch(styles, /body\.admin-print-report #adminEquipmentCalculator/);
});

test('administrator report selector lists available audits and facilities distinctly', () => {
    const { context, nodes } = createReportContext();
    context.currentUser = { role: 'admin' };
    context.audits.push({
        id: 'draft-library-audit',
        key: 'Library',
        facilityId: 'Library',
        status: 'draft',
        auditorName: 'Draft Auditor',
        inventory: [],
        facilityInfo: {},
        historicalData: [],
        photos: [],
        recommendations: []
    });
    context.audits.push({
        id: 'second-library-audit',
        key: 'Library',
        facilityId: 'Library',
        auditorName: 'Auditor Three',
        inventory: [{ category: 'Fans', name: 'Desk fan', watts: 30, qty: 1, hours: 2 }],
        facilityInfo: {},
        historicalData: [],
        photos: [],
        recommendations: []
    });
    context.audits.push({
        id: null,
        key: 'Annex',
        facilityId: 'Annex',
        inventory: [],
        facilityInfo: {},
        historicalData: [],
        photos: [],
        recommendations: []
    });

    context.initializeReportFacilitySelector();

    const values = nodes.reportFacilitySelector.options.map(option => option.value);
    const labels = nodes.reportFacilitySelector.options.map(option => option.textContent);
    assert.ok(values.includes('audit:library-audit'));
    assert.ok(values.includes('audit:second-library-audit'));
    assert.ok(values.includes('facility:Annex'));
    assert.ok(!values.includes('audit:draft-library-audit'));
    assert.ok(labels.includes('Library — Auditor One'));
    assert.ok(labels.includes('Library — Auditor Three'));
    assert.ok(labels.includes('All facilities and audits'));
    assert.equal(nodes.generateAuditReportButton.disabled, false);
});

test('administrator all-facilities report contains only university totals', () => {
    const { context, nodes } = createReportContext();
    context.currentUser = { role: 'admin' };

    context.generateAuditReport();

    assert.match(nodes.aiReportContent.textContent, /Energy consumption: 90\.00 kWh/);
    assert.doesNotMatch(nodes.aiReportContent.textContent, /Auditor|Annex|FACILITY DETAILS/i);
});

test('administrator can generate a report for the audit selected by its unique ID', () => {
    const { context, nodes } = createReportContext();
    context.currentUser = { role: 'admin', name: 'Admin' };
    context.audits.push({
        id: 'second-library-audit',
        key: 'Library',
        facilityId: 'Library',
        status: 'submitted',
        auditorName: 'Auditor Three',
        auditorEmail: 'auditor.three@example.com',
        facilityInfo: { authorName: 'Auditor Three' },
        energySettings: { tariffRate: 12, emissionFactor: 0.05 },
        inventory: [{ category: 'Fans', name: 'Desk fan', watts: 30, qty: 1, hours: 2 }],
        historicalData: [],
        photos: [],
        recommendations: []
    });
    context.updateUniversitySummary = () => {};
    context.updateFacilityLabels = () => {};
    context.updateCharts = () => {};
    context.getUniversityEnergySummary = () => ({
        summaries: [],
        totals: { kwh: 0, cost: 0, carbon: 0 }
    });
    context.saveAudits = () => {};
    context.loadActiveAudit = () => {};
    context.updateAuditReportDisplay = record => {
        nodes.aiReportContent.textContent = record.report;
    };
    context.loadRecommendations = [];
    context.AUDIT_REPORT_VERSION = 5;

    nodes.reportFacilitySelector.value = 'audit:second-library-audit';
    context.handleReportFacilitySelection();
    context.generateAuditReport();

    assert.equal(nodes.facilitySelector.value, 'second-library-audit');
    assert.equal(nodes.printFacilitySelector.value, 'second-library-audit');
    assert.match(nodes.aiReportContent.textContent, /Desk fan/);
    assert.match(nodes.aiReportContent.textContent, /Auditor Three/);
    assert.doesNotMatch(nodes.aiReportContent.textContent, /LED/);
});

test('selecting a named hostel report activates that hostel audit', () => {
    const { context, nodes } = createReportContext();
    let activeAuditLoads = 0;
    context.loadActiveAudit = () => {
        activeAuditLoads += 1;
    };
    nodes.reportFacilitySelector.value = 'Hostels:hostel a';

    context.handleReportFacilitySelection();

    assert.equal(context.selectedFacility, 'Hostels');
    assert.equal(context.selectedHostelName, 'Hostel A');
    assert.equal(nodes.auditorFacilitySelector.value, 'Hostels');
    assert.equal(nodes.hostelName.value, 'Hostel A');
    assert.equal(nodes.hostelNameGroup.style.display, 'flex');
    assert.equal(activeAuditLoads, 1);
});

test('selecting an inventory facility synchronizes the comprehensive report facility', () => {
    const { context, nodes } = createReportContext();
    context.loadActiveAudit = () => {};
    context.initializeReportFacilitySelector();
    nodes.facilitySelector.value = 'Library';

    context.handleFacilitySelection();

    assert.equal(nodes.reportFacilitySelector.value, 'audit:library-audit');
    assert.equal(nodes.printFacilitySelector.value, 'Library');
});

test('submit control stays visible, requires a recommendation, and is disabled for admins', () => {
    const nodes = {
        recommendationSubmitSection: { hidden: true },
        submitAuditForApprovalButton: { disabled: false },
        recommendationSubmitHint: { textContent: '' }
    };
    const context = {
        document: { getElementById: id => nodes[id] || null },
        currentUser: { role: 'auditor' },
        loadRecommendations: []
    };
    context.isAdministrator = () => context.currentUser.role === 'admin';
    vm.createContext(context);
    vm.runInContext(
        fs.readFileSync(path.join(repositoryRoot, 'js/recommendations.js'), 'utf8'),
        context,
        { filename: 'js/recommendations.js' }
    );

    context.updateRecommendationSubmitSection();
    assert.equal(nodes.recommendationSubmitSection.hidden, false);
    assert.equal(nodes.submitAuditForApprovalButton.disabled, true);

    context.loadRecommendations = [{ text: 'Replace inefficient lighting.' }];
    context.updateRecommendationSubmitSection();
    assert.equal(nodes.submitAuditForApprovalButton.disabled, false);

    context.currentUser = { role: 'admin' };
    context.updateRecommendationSubmitSection();
    assert.equal(nodes.submitAuditForApprovalButton.disabled, true);
    assert.match(nodes.recommendationSubmitHint.textContent, /Administrators cannot submit audits/);
});

test('shared submission loading removes drafts for administrators as well', async () => {
    const context = {
        currentUser: { role: 'admin' },
        isAdministrator: () => true,
        API_BASE: '',
        createEmptyFacilityInfo: () => ({}),
        apiRequest: async () => ({
            audits: [
                { id: 'draft-audit', status: 'draft' },
                { id: 'pending-audit', status: 'pending' }
            ]
        })
    };
    vm.createContext(context);
    vm.runInContext(
        fs.readFileSync(path.join(repositoryRoot, 'js/submissions.js'), 'utf8'),
        context,
        { filename: 'js/submissions.js' }
    );

    await context.loadSharedSubmissions();

    assert.deepEqual(Array.from(context.sharedSubmissions, item => item.id), ['pending-audit']);
});
