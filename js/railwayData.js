import {
    loadJson,
    loadOptionalJson,
    validateFeatureCollection
} from "./dataLoader.js";

import { APP_CONFIG } from "./config.js";

import {
    adaptN02,
    adaptCustomGeoJSON
} from "./n02Adapter.js";

import {
    adaptN05,
    makeRouteMatchKey
} from "./n05Adapter.js";

import { adaptPre1950 } from "./pre1950Adapter.js";

export async function loadRailwayData() {
    const [
        n02Raw,
        n05Raw,
        stationData
    ] = await Promise.all([
        loadJson(APP_CONFIG.data.n02),
        loadJson(APP_CONFIG.data.n05),
        loadJson(APP_CONFIG.data.stations)
    ]);

    if (
        !stationData ||
        stationData.type !== "N05StationCollection" ||
        !Array.isArray(stationData.operators) ||
        !Array.isArray(stationData.stations)
    ) {
        throw new Error("N05-25の駅データ形式が正しくありません。");
    }

    validateFeatureCollection(n02Raw, "N02");
    validateFeatureCollection(n05Raw, "N05-25");

    const [
        routesData,
        historyData,
        historicalRaw,
        unfinishedRaw,
        operatorsData,
        pre1950Raw
    ] = await Promise.all([
        loadOptionalJson(
            APP_CONFIG.data.routes,
            { routes: [] }
        ),

        loadOptionalJson(
            APP_CONFIG.data.history,
            { sections: [] }
        ),

        loadOptionalJson(
            APP_CONFIG.data.historical,
            {
                type: "FeatureCollection",
                features: []
            }
        ),

        loadOptionalJson(
            APP_CONFIG.data.unfinished,
            {
                type: "FeatureCollection",
                features: []
            }
        ),

        loadOptionalJson(
            APP_CONFIG.data.operators,
            { operators: [] }
        ),

        loadOptionalJson(
            APP_CONFIG.data.pre1950,
            {
                type: "FeatureCollection",
                features: []
            }
        )
    ]);

    validateFeatureCollection(
        pre1950Raw,
        "戦前路線"
    );

    const n05Routes = adaptN05(n05Raw);

    const n05RouteKeys = new Set(
        n05Routes.map(route =>
            makeRouteMatchKey(
                route.name,
                route.originalOperator
            )
        )
    );

    const n02FallbackRoutes = adaptN02(n02Raw)
        .filter(route =>
            !n05RouteKeys.has(
                makeRouteMatchKey(
                    route.name,
                    route.operator
                )
            )
        )
        .map(route => ({
            ...route,
            id: `n02-fallback-${route.id}`,
            routeGroupKey: `n02-fallback-${makeRouteMatchKey(
                route.name,
                route.operator
            )}`,
            source: "n02Fallback",
            status: "営業",
            snapshotYear: 2021,
            periodStart: 2021,
            periodEnd: 2025
        }));

    const historicalRoutes = adaptCustomGeoJSON(
        historicalRaw,
        "historical"
    );

    const unfinishedRoutes = adaptCustomGeoJSON(
        unfinishedRaw,
        "unfinished"
    );

    const pre1950Routes = adaptPre1950(pre1950Raw);

    const allRoutes = [
        ...n05Routes,
        ...n02FallbackRoutes,
        ...historicalRoutes,
        ...unfinishedRoutes,
        ...pre1950Routes
    ];

    const historySections = Array.isArray(historyData.sections)
        ? historyData.sections
        : [];

    const routeRecords = Array.isArray(routesData.routes)
        ? routesData.routes
        : [];

    const routeRecordMap = new Map(
        routeRecords.map(route => [route.id, route])
    );

    const historyMap = new Map(
        historySections.map(section => [section.routeId, section])
    );

    for (const route of allRoutes) {
        const record = routeRecordMap.get(route.id);
        const history = historyMap.get(route.id);

        if (record) {
            Object.assign(route, {
                aliases: record.aliases || [],
                description: record.description || "",
                category: record.category || null
            });
        }

        if (history) {
            route.history = history.periods || [];
            route.opened = history.opened || route.opened;
            route.closed = history.closed || route.closed;
        }
    }

    return {
        routes: allRoutes,
        stationData,

        n05Count: n05Routes.length,
        n02FallbackCount: n02FallbackRoutes.length,
        historicalCount: historicalRoutes.length,
        unfinishedCount: unfinishedRoutes.length,
        pre1950Count: pre1950Routes.length,

        operators: operatorsData.operators || []
    };
}