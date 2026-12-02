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
    const match = String(value).match(/\d{4}/);
    return match ? Number(match[0]) : null;
}

export function adaptN05(geojson) {
    if (!geojson || geojson.type !== "FeatureCollection" || !Array.isArray(geojson.features)) {
        throw new Error("N05-25のGeoJSONデータが正しくありません。");
    }

    return geojson.features
        .filter(feature => feature.geometry && feature.properties)
        .map((feature, index) => {
            const properties = feature.properties;
            const originalOperator = String(properties.N05_003 || "");
            const institutionType = String(properties.N05_001 || "");
            const formerJnr = institutionType === "1" || institutionType === "2" ||
                originalOperator.includes("旧国鉄") || originalOperator === "日本国有鉄道";
            const operator = originalOperator.replace(/[（(]旧国鉄[）)]/g, "");
            const periodStartRaw = parseYear(properties.N05_005b);
            const periodEnd = parseYear(properties.N05_005e);
            const opened = parseYear(properties.N05_004);
            const periodStart = periodStartRaw === 999 || periodStartRaw === null
                ? 1950
                : periodStartRaw;
            const lineName = String(properties.N05_002 || "名称不明");
            const normalizedName = normalizeRouteName(lineName);
            const normalizedOperator = normalizeOperatorName(originalOperator);
            const routeGroupKey = properties.N05_006
                ? `n05-relation-${properties.N05_006}`
                : `n05-name-${normalizedName}-operator-${normalizedOperator}`;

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
                periodEnd: periodEnd === 9999 ? null : periodEnd,
                periodEndRaw: periodEnd,
                isHistoricalVersion: periodEnd !== 9999,
                geometryNote: properties.N05_009 || "",
                transitionNote: properties.N05_008 || "",
                history: null,
                geometry: feature.geometry,
                originalProperties: properties
            };
        });
}
