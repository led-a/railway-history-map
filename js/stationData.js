import { normalizeRouteName, normalizeOperatorName } from "./n05Adapter.js";
import { getOperatorNameAtYear } from "./history.js";

function routeKey(value) {
    const normalized = normalizeRouteName(value);
    const fallback = String(value ?? "")
        .normalize("NFKC")
        .toLocaleLowerCase("ja")
        .replace(/[（(].*?[）)]/g, "")
        .replace(/[\s　・]/g, "");

    return normalized || fallback;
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

function getRouteGroupIdentity(route) {
    return `${route.source || "unknown"}::${route.routeGroupKey || route.id || routeKey(route.name)}`;
}

function getGeometryLines(geometry) {
    if (!geometry) return [];

    if (geometry.type === "LineString") {
        return [geometry.coordinates];
    }

    if (geometry.type === "MultiLineString") {
        return geometry.coordinates;
    }

    if (geometry.type === "GeometryCollection") {
        return geometry.geometries.flatMap(getGeometryLines);
    }

    return [];
}

function getDistanceToSegment(lng, lat, a, b) {
    const lngScale = 111320 * Math.cos(lat * Math.PI / 180);
    const latScale = 110540;

    const ax = (a[0] - lng) * lngScale;
    const ay = (a[1] - lat) * latScale;
    const bx = (b[0] - lng) * lngScale;
    const by = (b[1] - lat) * latScale;

    const dx = bx - ax;
    const dy = by - ay;

    const lengthSquared = dx * dx + dy * dy;

    const t = lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));

    return Math.hypot(ax + dx * t, ay + dy * t);
}

function getRouteDistanceMeters(station, routes) {
    const lng = Number(station.lng);
    const lat = Number(station.lat);

    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
        return Infinity;
    }

    let minimum = Infinity;

    for (const route of routes) {
        for (const line of getGeometryLines(route.geometry)) {
            for (let i = 1; i < line.length; i++) {
                minimum = Math.min(
                    minimum,
                    getDistanceToSegment(lng, lat, line[i - 1], line[i])
                );
            }

            if (line.length === 1) {
                minimum = Math.min(
                    minimum,
                    getDistanceToSegment(lng, lat, line[0], line[0])
                );
            }
        }
    }

    return minimum;
}

function routeMatchesOperators(route, operatorCandidates, year) {
    const candidates = new Set();

    addOperatorCandidate(candidates, route.originalOperator);
    addOperatorCandidate(candidates, route.operator);
    addOperatorCandidate(candidates, getOperatorNameAtYear(route, year));

    if (route.formerJnr) {
        addOperatorCandidate(candidates, "日本国有鉄道");
    }

    return [...candidates].some(key => operatorCandidates.has(key));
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
    
    const spatialRouteGroups = new Map();
    
    for (const route of visibleRailways) {
        if (route.source !== railway.source) continue;
        if (routeKey(route.name) !== routeKey(railway.name)) continue;
    
        if (!routeMatchesOperators(route, operatorCandidates, year)) {
            continue;
        }
    
        const key = getRouteGroupIdentity(route);
    
        if (!spatialRouteGroups.has(key)) {
            spatialRouteGroups.set(key, []);
        }
    
        spatialRouteGroups.get(key).push(route);
    }
    
    const selectedGroupKey = getRouteGroupIdentity(railway);
    
    if (
        spatialRouteGroups.size > 1 &&
        spatialRouteGroups.has(selectedGroupKey)
    ) {
        matched = matched.filter(station => {
            const distances = [...spatialRouteGroups].map(([key, routes]) => ({
                key,
                distance: getRouteDistanceMeters(station, routes)
            }));
    
            const selectedDistance = distances.find(
                item => item.key === selectedGroupKey
            )?.distance;
    
            if (!Number.isFinite(selectedDistance)) return true;
    
            const nearestDistance = Math.min(
                ...distances.map(item => item.distance)
            );
    
            return selectedDistance <= nearestDistance + 25;
        });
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