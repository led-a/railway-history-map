export async function loadJson(path) {
    const response = await fetch(path);
    if (!response.ok) {
        throw new Error(`データの読み込みに失敗しました: ${path} (${response.status})`);
    }
    return response.json();
}

export async function loadOptionalJson(path, fallback = null) {
    try {
        return await loadJson(path);
    } catch (error) {
        console.warn(error.message);
        return fallback;
    }
}

export function validateFeatureCollection(data, name = "GeoJSON") {
    if (!data || data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
        throw new Error(`${name}の形式が正しくありません。`);
    }
    return data;
}