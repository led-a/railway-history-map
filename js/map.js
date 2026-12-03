import { getRailwayDisplayName } from "./history.js";
import { APP_CONFIG } from "./config.js";

let map;
let railwayLayer;
let canvasRenderer;
let focusLayer = null;
const layerCache = new Map();

function getRouteColor(railway) {
    if (railway.source === "unfinished") return APP_CONFIG.colors.unfinished;
    return APP_CONFIG.colors[railway.operatorType] || APP_CONFIG.colors.other;
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getRailwayStyle(railway) {
    const unfinished = railway.source === "unfinished";
    const zoom = map.getZoom();
    const weight = zoom < 8
        ? 2.5 * Math.pow(0.65, 8 - zoom)
        : 2.5 * Math.pow(1.08, zoom - 8);
    const adjustedWeight = Math.min(4, Math.max(0.35, weight));

    return {
        color: getRouteColor(railway),
        weight: unfinished ? adjustedWeight * 1.15 : adjustedWeight,
        opacity: 0.9,
        dashArray: unfinished ? "7 6" : null,
        lineCap: "round",
        lineJoin: "round"
    };
}

function getCoordinateLines(geometry) {
    if (!geometry) return [];
    if (geometry.type === "LineString") return [geometry.coordinates];
    if (geometry.type === "MultiLineString") return geometry.coordinates;
    return [];
}

function toLeafletLines(geometry) {
    return getCoordinateLines(geometry).map(line =>
        line.map(([lng, lat]) => [lat, lng])
    );
}

function getEndpointDistance(a, b) {
    return L.latLng(a[0], a[1]).distanceTo(L.latLng(b[0], b[1]));
}

// 同じ関係IDを持つ線路の端点が少しずれている場合、近い端点同士を接続する。
// 上市付近の約150mのデータ上の隙間を補正する。
function mergeNearbyLines(lines, maxGapMeters = 200) {
    const pending = [];
    const isolated = [];

    for (const line of lines) {
        if (line.length >= 2) {
            pending.push(line.slice());
        } else {
            isolated.push(line);
        }
    }

    const merged = [];

    while (pending.length > 0) {
        let current = pending.shift();

        while (true) {
            let bestMatch = null;

            for (let i = 0; i < pending.length; i++) {
                const candidate = pending[i];
                const reversed = [...candidate].reverse();

                const options = [
                    {
                        distance: getEndpointDistance(
                            current[current.length - 1],
                            candidate[0]
                        ),
                        points: candidate,
                        prepend: false
                    },
                    {
                        distance: getEndpointDistance(
                            current[current.length - 1],
                            candidate[candidate.length - 1]
                        ),
                        points: reversed,
                        prepend: false
                    },
                    {
                        distance: getEndpointDistance(
                            candidate[candidate.length - 1],
                            current[0]
                        ),
                        points: candidate,
                        prepend: true
                    },
                    {
                        distance: getEndpointDistance(
                            candidate[0],
                            current[0]
                        ),
                        points: reversed,
                        prepend: true
                    }
                ];

                for (const option of options) {
                    if (
                        option.distance <= maxGapMeters &&
                        (!bestMatch || option.distance < bestMatch.distance)
                    ) {
                        bestMatch = {
                            ...option,
                            index: i
                        };
                    }
                }
            }

            if (!bestMatch) break;

            if (bestMatch.prepend) {
                current = [...bestMatch.points, ...current];
            } else {
                current = [...current, ...bestMatch.points];
            }

            pending.splice(bestMatch.index, 1);
        }

        merged.push(current);
    }

    return [...merged, ...isolated];
}

function findNearestRailway(railways, latlng) {
    const target = map.latLngToLayerPoint(latlng);
    let nearestRailway = null;
    let nearestDistance = Infinity;

    for (const railway of railways) {
        for (const line of getCoordinateLines(railway.geometry)) {
            if (line.length === 1) {
                const [lng, lat] = line[0];
                const point = map.latLngToLayerPoint([lat, lng]);
                const dx = target.x - point.x;
                const dy = target.y - point.y;
                const distance = dx * dx + dy * dy;

                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestRailway = railway;
                }
                continue;
            }

            for (let i = 1; i < line.length; i++) {
                const [lng1, lat1] = line[i - 1];
                const [lng2, lat2] = line[i];
                const a = map.latLngToLayerPoint([lat1, lng1]);
                const b = map.latLngToLayerPoint([lat2, lng2]);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const lengthSquared = dx * dx + dy * dy;
                const t = lengthSquared === 0
                    ? 0
                    : Math.max(0, Math.min(1,
                        ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSquared
                    ));
                const nearestX = a.x + t * dx;
                const nearestY = a.y + t * dy;
                const distanceX = target.x - nearestX;
                const distanceY = target.y - nearestY;
                const distance = distanceX * distanceX + distanceY * distanceY;

                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestRailway = railway;
                }
            }
        }
    }

    return nearestRailway;
}

export function initMap() {
    map = L.map("map", {
        center: APP_CONFIG.map.center,
        zoom: APP_CONFIG.map.zoom,
        minZoom: APP_CONFIG.map.minZoom,
        maxZoom: APP_CONFIG.map.maxZoom,
        preferCanvas: true,
        zoomAnimation: true,
        fadeAnimation: true,
        markerZoomAnimation: true
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: APP_CONFIG.map.maxZoom
    }).addTo(map);

    canvasRenderer = L.canvas({ padding: 0.5, tolerance: 6 });
    railwayLayer = L.featureGroup().addTo(map);

    map.on("zoomend", () => {
        for (const layer of railwayLayer.getLayers()) {
            if (layer.railwayData) {
                layer.setStyle(getRailwayStyle(layer.railwayData));
            }
        }
    });

    return map;
}

export function renderRailways(railways, year = APP_CONFIG.timeline.initialYear) {
    if (!map || !railwayLayer) return;

    if (focusLayer) {
        map.removeLayer(focusLayer);
        focusLayer = null;
    }

    const groups = new Map();

    for (const railway of railways) {
        const groupKey = railway.routeGroupKey
            ? JSON.stringify([
                railway.source,
                railway.routeGroupKey
            ])
            : JSON.stringify([
                railway.source,
                railway.operatorType,
                railway.operator,
                railway.name,
                railway.status
            ]);

        let group = groups.get(groupKey);

        if (!group) {
            group = { railway, railways: [] };
            groups.set(groupKey, group);
        }

        group.railways.push(railway);
    }

    const wantedLayers = new Set();

    for (const [groupKey, group] of groups) {
        const cacheKey = `${groupKey}|${group.railways.map(route => route.id).join(",")}`;
        let layer = layerCache.get(cacheKey);

        if (!layer) {
            const rawLines = group.railways.flatMap(route =>
                toLeafletLines(route.geometry)
            );

            const lines = mergeNearbyLines(rawLines);

            if (lines.length === 0) continue;

            const railway = group.railways[0];

            layer = L.polyline(lines, {
                renderer: canvasRenderer,
                ...getRailwayStyle(railway),
                smoothFactor: 2.5
            });

            layer.railwayData = railway;

            const groupRailways = group.railways;

            layer.on("click", event => {
                const selectedRailway = findNearestRailway(
                    groupRailways,
                    event.latlng
                );

                if (selectedRailway) {
                    window.dispatchEvent(new CustomEvent("railway-selected", {
                        detail: selectedRailway
                    }));
                }
            });

            layerCache.set(cacheKey, layer);
        }
        
        const currentRailway = group.railways[0];
        
        layer.setStyle(getRailwayStyle(currentRailway));
        layer.railwayData = currentRailway;

        const displayName = escapeHtml(
            getRailwayDisplayName(group.railway, year)
        );

        if (layer.getTooltip()) {
            layer.setTooltipContent(displayName);
        } else {
            layer.bindTooltip(displayName, {
                sticky: true,
                direction: "top"
            });
        }

        wantedLayers.add(layer);

        if (!railwayLayer.hasLayer(layer)) {
            railwayLayer.addLayer(layer);
        }
    }

    for (const layer of railwayLayer.getLayers()) {
        if (!wantedLayers.has(layer)) {
            railwayLayer.removeLayer(layer);
        }
    }
}

export function fitMapToRailways(railways = []) {
    if (!map || !railwayLayer) return;

    if (railwayLayer.getLayers().length > 0) {
        const bounds = railwayLayer.getBounds();

        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [25, 25] });
        }
    } else if (railways.length === 0) {
        map.setView(APP_CONFIG.map.center, APP_CONFIG.map.zoom);
    }
}

export function focusRailway(
    railway,
    railways = [railway],
    year = APP_CONFIG.timeline.initialYear
) {
    if (!map || !railway) return;

    clearRailwayFocus();

    const matchingRailways = railway.routeGroupKey
        ? railways.filter(route =>
            route.source === railway.source &&
            route.routeGroupKey === railway.routeGroupKey
        )
        : railway.id
            ? railways.filter(route => route.id === railway.id)
            : [railway];

    const lines = matchingRailways.flatMap(route =>
        toLeafletLines(route.geometry)
    );

    if (lines.length === 0) return;

    focusLayer = L.polyline(
        lines.length === 1 ? lines[0] : lines,
        {
            renderer: canvasRenderer,
            color: "#a855f7",
            weight: 5,
            opacity: 1,
            lineCap: "round",
            lineJoin: "round",
            smoothFactor: 1,
            interactive: false
        }
    ).addTo(map);

    const bounds = focusLayer.getBounds();

    if (bounds.isValid()) {
        map.fitBounds(bounds, {
            padding: [70, 70],
            maxZoom: 12
        });
    }

    focusLayer.bindTooltip(
        escapeHtml(getRailwayDisplayName(railway, year)),
        {
            direction: "top",
            permanent: false
        }
    );

    focusLayer.openTooltip();
}

export function clearRailwayFocus() {
    if (!map || !focusLayer) return;

    map.removeLayer(focusLayer);
    focusLayer = null;
}