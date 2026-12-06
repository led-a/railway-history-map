function parseYear(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
        return Math.trunc(value);
    }

    const match = String(value).match(/\d{4}/);

    return match ? Number(match[0]) : null;
}

function classifyOperator(operator) {
    const name = String(operator || "");

    if (
        name.includes("鉄道省") ||
        name.includes("運輸通信省") ||
        name.includes("運輸省")
    ) {
        return "ministry";
    }

    if (
        name.includes("日本国有鉄道") ||
        name.includes("国鉄") ||
        name.includes("旧国鉄")
    ) {
        return "jnr";
    }

    if (/^JR/.test(name)) {
        return "jr";
    }

    return "other";
}

function isLineGeometry(geometry) {
    if (!geometry) return false;

    if (geometry.type === "LineString") {
        return Array.isArray(geometry.coordinates) &&
            geometry.coordinates.length >= 2;
    }

    if (geometry.type === "MultiLineString") {
        return Array.isArray(geometry.coordinates) &&
            geometry.coordinates.some(
                line => Array.isArray(line) && line.length >= 2
            );
    }

    return false;
}

function getRouteGroupKey(properties, routeId) {
    const n05Key = String(
        properties.n05RouteGroupKey || ""
    ).trim();

    if (n05Key) {
        // 1950年以降のN05路線と同じ系統として扱う。
        return n05Key;
    }

    // 1950年以前に廃止された路線など。
    return `pre1950-${routeId}`;
}

export function adaptPre1950(geojson) {
    if (
        !geojson ||
        geojson.type !== "FeatureCollection" ||
        !Array.isArray(geojson.features)
    ) {
        throw new Error("戦前路線GeoJSONの形式が正しくありません。");
    }

    const routes = [];

    geojson.features.forEach((feature, index) => {
        if (!feature || !isLineGeometry(feature.geometry)) {
            console.warn(
                `戦前路線データの${index + 1}件目をスキップしました。 geometryが不正です。`
            );
            return;
        }

        const properties = feature.properties || {};

        const routeId = String(
            properties.routeId ||
            properties.id ||
            `route-${index + 1}`
        );

        const name = String(
            properties.name ||
            properties.lineName ||
            "名称不明"
        );

        const operator = String(
            properties.operator ||
            properties.operatorName ||
            ""
        );

        const operatorType = String(
            properties.operatorType ||
            classifyOperator(operator)
        );

        const rawStart = parseYear(properties.validFrom) ??
            parseYear(properties.opened);

        const rawEnd = parseYear(properties.validTo) ??
            parseYear(properties.closed) ??
            1949;

        if (rawStart === null) {
            console.warn(
                `戦前路線「${name}」をスキップしました。validFromまたはopenedが必要です。`
            );
            return;
        }

        // このファイルは1872〜1949年の線路形状を担当する。
        // 1950年以降は既存のN05データに引き継ぐ。
        const validFrom = Math.max(1872, rawStart);
        const validTo = Math.min(1949, rawEnd);

        if (
            validFrom > 1949 ||
            validTo < 1872 ||
            validFrom > validTo
        ) {
            return;
        }

        const routeGroupKey = getRouteGroupKey(
            properties,
            routeId
        );

        routes.push({
            id: String(
                properties.id ||
                `pre1950-${routeId}-${index + 1}`
            ),

            routeId,
            routeGroupKey,

            // N05との接続確認用のキー。
            n05RouteGroupKey: properties.n05RouteGroupKey || null,

            name,
            operator,
            originalOperator: operator,
            operatorType,

            status: properties.status || "営業",

            source: "pre1950",

            validFrom,
            validTo,

            opened: parseYear(properties.opened),
            closed: parseYear(properties.closed),

            historyNote: String(
                properties.historyNote ||
                properties.transitionNote ||
                ""
            ),

            geometryNote: String(
                properties.geometryNote || ""
            ),

            sourceInfo: String(
                properties.sourceInfo || ""
            ),

            sourceUrl: String(
                properties.sourceUrl || ""
            ),

            confidence: properties.confidence || null,

            geometry: feature.geometry,
            originalProperties: properties
        });
    });

    return routes;
}