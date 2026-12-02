import { normalizeRouteName, normalizeOperatorName } from "./n05Adapter.js";
import { getOperatorNameAtYear } from "./history.js";

function routeKey(value) {
    const normalized = normalizeRouteName(value);
    return normalized || String(value ?? "").normalize("NFKC").toLocaleLowerCase("ja").replace(/[\s　・]/g, "");
}

function compareStationOrder(a, b) {
    const aOrder = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const bOrder = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;

    if (aOrder !== bOrder) return aOrder - bOrder;

    return (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0) ||
        String(a.stationId ?? "").localeCompare(String(b.stationId ?? ""), "en");
}

function addOperatorCandidate(set, value) {
    if (!value) return;

    for (const name of String(value).split("・")) {
        const normalized = normalizeOperatorName(name);
        if (normalized) set.add(normalized);
    }
}

export function createStationIndex(stationData) {
    if (!stationData || stationData.type !== "N05StationCollection" || !Array.isArray(stationData.stations)) {
        throw new Error("駅一覧を作成できません。N05-25駅データの形式が正しくありません。");
    }

    const index = new Map();
    const operators = stationData.operators || [];

    for (const record of stationData.stations) {
        const [lng, lat, startYear, endYear, name, operatorIndex, lineName, stationId] = record;
        if (!name || !lineName) continue;

        const key = routeKey(lineName);
        if (!key) continue;

        let rows = index.get(key);
        if (!rows) {
            rows = [];
            index.set(key, rows);
        }

        const operator = operators[operatorIndex] || "";
        const numericStart = Number(startYear);
        const numericEnd = endYear === null || endYear === undefined ? null : Number(endYear);
        const id = String(stationId || "");
        const orderMatch = id.match(/(\d+)$/);

        rows.push({
            name: String(name),
            operatorKey: normalizeOperatorName(operator),
            startYear: Number.isFinite(numericStart) ? numericStart : 1950,
            endYear: Number.isFinite(numericEnd) ? numericEnd : null,
            stationId: id,
            order: orderMatch ? Number(orderMatch[1]) : Number.MAX_SAFE_INTEGER,
            sourceOrder: rows.length,
            lng,
            lat
        });
    }

    for (const rows of index.values()) {
        rows.sort(compareStationOrder);
    }

    return index;
}

export function getStationsForRailway(stationIndex, railway, year, visibleRailways = []) {
    if (!stationIndex || !railway) return [];

    const records = stationIndex.get(routeKey(railway.name)) || [];
    if (records.length === 0) return [];

    const relatedRailways = railway.routeGroupKey
        ? visibleRailways.filter(route => route.routeGroupKey === railway.routeGroupKey)
        : visibleRailways.filter(route => routeKey(route.name) === routeKey(railway.name));

    const routeCandidates = relatedRailways.length > 0
        ? relatedRailways
        : [railway];

    const operatorCandidates = new Set();

    for (const route of routeCandidates) {
        addOperatorCandidate(operatorCandidates, route.originalOperator);
        addOperatorCandidate(operatorCandidates, route.operator);
        addOperatorCandidate(operatorCandidates, getOperatorNameAtYear(route, year));

        if (route.formerJnr) {
            addOperatorCandidate(operatorCandidates, "日本国有鉄道");
        }
    }

    addOperatorCandidate(operatorCandidates, railway.originalOperator);
    addOperatorCandidate(operatorCandidates, railway.operator);
    addOperatorCandidate(operatorCandidates, getOperatorNameAtYear(railway, year));

    if (railway.formerJnr) {
        addOperatorCandidate(operatorCandidates, "日本国有鉄道");
    }

    let matched = records.filter(record =>
        operatorCandidates.has(record.operatorKey)
    );

    if (matched.length === 0) {
        const uniqueOperators = new Set(records.map(record => record.operatorKey));

        if (uniqueOperators.size === 1) {
            matched = records;
        }
    }

    const active = matched.filter(record =>
        year >= record.startYear &&
        (record.endYear === null || year <= record.endYear)
    );

    const seen = new Set();
    const result = [];

    for (const station of active) {
        const dedupeKey = station.stationId
            ? `${station.stationId}|${station.name}`
            : `${station.name}|${station.lng}|${station.lat}`;

        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        result.push({
            name: station.name,
            stationId: station.stationId,
            order: station.order,
            sourceOrder: station.sourceOrder,
            lat: station.lat,
            lng: station.lng
        });
    }

    result.sort(compareStationOrder);

    return result;
}