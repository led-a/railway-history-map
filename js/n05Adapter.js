function normalizeText(value) {
    return String(value ?? "").normalize("NFKC").toLocaleLowerCase("ja");
}

export function normalizeRouteName(value) {
    return normalizeText(value)
        .replace(/[（(].*?[）)]/g, "")
        .replace(/本線/g, "")
        .replace(/線/g, "")
        .replace(/鉄道/g, "")
        .replace(/[\s　・]/g, "");
}

export function normalizeOperatorName(value) {
    return normalizeText(value)
        .replace(/[（(]旧国鉄[）)]/g, "")
        .replace(/一般社団法人|一般財団法人|公益社団法人|公益財団法人|財団法人|株式会社|有限会社/g, "")
        .replace(/[\s　・]/g, "");
}

export function makeRouteMatchKey(name, operator) {
    return `${normalizeRouteName(name)}::${normalizeOperatorName(operator)}`;
}

function parseYear(value) {
    if (value === null || value === undefined || value === "") return null;

    const text = String(value).trim();
    if (text === "999" || text === "9999") return Number(text);

    const match = text.match(/\d{4}/);
    return match ? Number(match[0]) : null;
}

function mergeRoutePeriods(routes) {
    const periods = routes
        .filter(route => Number.isInteger(route.periodStart) && route.periodStart >= 1000)
        .map(route => ({
            start: route.periodStart,
            end: route.periodEndRaw === 9999
                ? Infinity
                : route.periodEndRaw === 999 || route.periodEndRaw === null
                    ? null
                    : route.periodEndRaw
        }))
        .sort((a, b) => a.start - b.start);

    const merged = [];

    for (const period of periods) {
        const previous = merged[merged.length - 1];

        const canMerge = previous && (
            previous.end === Infinity ||
            (previous.end !== null && period.start <= previous.end + 1) ||
            (previous.end === null && period.start === previous.start)
        );

        if (!canMerge) {
            merged.push({ ...period });
            continue;
        }

        if (previous.end === Infinity || period.end === Infinity) {
            previous.end = Infinity;
        } else if (previous.end === null || period.end === null) {
            previous.end = null;
        } else {
            previous.end = Math.max(previous.end, period.end);
        }
    }

    return merged;
}

function attachRouteHistory(routes) {
    const groups = new Map();

    for (const route of routes) {
        if (!groups.has(route.routeGroupKey)) {
            groups.set(route.routeGroupKey, []);
        }

        groups.get(route.routeGroupKey).push(route);
    }

    for (const groupRoutes of groups.values()) {
        const openingYears = groupRoutes
            .map(route => route.opened)
            .filter(year =>
                Number.isInteger(year) &&
                year >= 1000 &&
                year < 9999
            );

        const routeHistory = {
            openingYear: openingYears.length > 0
                ? Math.min(...openingYears)
                : null,
            periods: mergeRoutePeriods(groupRoutes)
        };

        for (const route of groupRoutes) {
            route.routeHistory = routeHistory;
        }
    }
}

export function adaptN05(geojson) {
    if (!geojson || geojson.type !== "FeatureCollection" || !Array.isArray(geojson.features)) {
        throw new Error("N05-25のGeoJSONデータが正しくありません。");
    }

    const routes = geojson.features
        .filter(feature => feature.geometry && feature.properties)
        .map((feature, index) => {
            const properties = feature.properties;
            const originalOperator = String(properties.N05_003 || "");
            const institutionType = String(properties.N05_001 || "");

            const formerJnr = institutionType === "1" || institutionType === "2" ||
                originalOperator.includes("旧国鉄") || originalOperator === "日本国有鉄道";

            const operator = originalOperator.replace(/[（(]旧国鉄[）)]/g, "");

            const periodStartRaw = parseYear(properties.N05_005b);
            const periodEndRaw = parseYear(properties.N05_005e);
            const openedRaw = parseYear(properties.N05_004);

            const periodStart = periodStartRaw === 999 || periodStartRaw === 9999
                ? null
                : periodStartRaw;

            const periodEnd = periodEndRaw === 999 || periodEndRaw === 9999
                ? null
                : periodEndRaw;

            const opened = openedRaw === 999 || openedRaw === 9999
                ? null
                : openedRaw;

            const lineName = String(properties.N05_002 || "名称不明");
            const normalizedName = normalizeRouteName(lineName);
            const normalizedOperator = normalizeOperatorName(originalOperator);
            const routeNameIdentity = normalizeText(lineName)
                .replace(/[\s　・]/g, "");
            
            const operatorIdentity = formerJnr
                ? "jr-family"
                : normalizedOperator;
            
            const routeGroupKey = properties.N05_006
                ? `n05-relation-${properties.N05_006}-name-${routeNameIdentity}-operator-${operatorIdentity}`
                : `n05-name-${routeNameIdentity}-operator-${operatorIdentity}`;
            return {
                id: `n05-${index}`,
                routeGroupKey,
                relationshipId: properties.N05_006 || null,
                name: lineName,
                operator,
                originalOperator,
                operatorType: formerJnr ? "jr" : "other",
                formerJnr,
                status: "営業",
                source: "n05",
                opened,
                periodStart,
                periodEnd,
                periodEndRaw,
                isHistoricalVersion: Number.isInteger(periodEndRaw) &&
                    periodEndRaw !== 999 &&
                    periodEndRaw !== 9999,
                geometryNote: properties.N05_009 || "",
                transitionNote: properties.N05_008 || "",
                history: null,
                geometry: feature.geometry,
                originalProperties: properties
            };
        });

    attachRouteHistory(routes);

    return routes;
}