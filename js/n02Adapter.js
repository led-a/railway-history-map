const JR_OPERATORS = new Set([
    "北海道旅客鉄道",
    "東日本旅客鉄道",
    "東海旅客鉄道",
    "西日本旅客鉄道",
    "四国旅客鉄道",
    "九州旅客鉄道",
    "日本貨物鉄道"
]);
function classifyOperator(operator) {
    if (!operator) return "other";
    if (JR_OPERATORS.has(operator) || /^JR/.test(operator)) return "jr";
    if (operator.includes("日本国有鉄道") || operator.includes("国鉄")) return "jnr";
    if (operator.includes("鉄道省") || operator.includes("運輸通信省")) return "ministry";
    return "other";
}
export function adaptN02(geojson) {
    if (!geojson || !Array.isArray(geojson.features)) {
        throw new Error("N02のGeoJSONデータが正しくありません。");
    }
    return geojson.features
        .filter(feature => feature.geometry && feature.properties)
        .map((feature, index) => {
            const properties = feature.properties;
            const operator = properties.N02_004 || "";
            return {
                id: `n02-${index}`,
                name: properties.N02_003 || "名称不明",
                operator,
                operatorType: classifyOperator(operator),
                railwayType: properties.N02_001 || null,
                companyType: properties.N02_002 || null,
                status: "営業",
                source: "n02",
                history: null,
                geometry: feature.geometry,
                originalProperties: properties
            };
        });
}
export function adaptCustomGeoJSON(geojson, source) {
    if (!geojson || !Array.isArray(geojson.features)) return [];
    return geojson.features
        .filter(feature => feature.geometry)
        .map((feature, index) => {
            const properties = feature.properties || {};
            const operator = properties.operator || properties.operatorName || "";
            return {
                id: properties.id || `${source}-${index}`,
                name: properties.name || properties.lineName || "名称不明",
                operator,
                operatorType: properties.operatorType || classifyOperator(operator),
                railwayType: properties.railwayType || null,
                status: properties.status || (source === "unfinished" ? "未成" : "廃止"),
                source,
                history: Array.isArray(properties.history) ? properties.history : null,
                opened: properties.opened || null,
                closed: properties.closed || null,
                geometry: feature.geometry,
                originalProperties: properties
            };
        });
}