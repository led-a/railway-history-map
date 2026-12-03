import { APP_CONFIG } from "./config.js";

function getStationOperatorType(operator, year) {
    if (operator.includes("鉄道省")) return "ministry";

    if (operator.includes("旧国鉄") || operator === "日本国有鉄道") {
        return year < 1987 ? "jnr" : "jr";
    }

    if ([
        "北海道旅客鉄道",
        "東日本旅客鉄道",
        "東海旅客鉄道",
        "西日本旅客鉄道",
        "四国旅客鉄道",
        "九州旅客鉄道",
        "日本貨物鉄道"
    ].some(name => operator.includes(name))) {
        return "jr";
    }

    return "other";
}

const StationCanvasLayer = L.Layer.extend({
    initialize(data) {
        this._data = data;
        this._year = APP_CONFIG.timeline.initialYear;
        this._operatorFilter = new Set(["jr"]);
        this._enabled = true;
        this._padding = 0.1;
        this._canvas = null;
        this._context = null;
        this._bounds = null;
        this._topLeft = null;
        this._zoom = null;
        this._selectedStation = null;
        this._stationMoveEndHandler = null;
    },

    onAdd(map) {
        this._map = map;

        let pane = map.getPane("stationPane");
        if (!pane) pane = map.createPane("stationPane");
        pane.style.zIndex = "450";
        pane.style.pointerEvents = "none";

        this._canvas = L.DomUtil.create("canvas", "leaflet-station-canvas");
        L.DomUtil.addClass(this._canvas, "leaflet-zoom-animated");
        this._canvas.setAttribute("aria-hidden", "true");
        this._canvas.style.transformOrigin = "0 0";
        this._context = this._canvas.getContext("2d", { alpha: true });
        pane.appendChild(this._canvas);

        // Leafletのズームアニメーション中はCanvas全体を同じ座標変換で追従させる。
        map.on("moveend zoomend resize", this._reset, this);
        map.on("zoomanim", this._animateZoom, this);
        this._reset();
    },

    onRemove(map) {
        map.off("moveend zoomend resize", this._reset, this);
        map.off("zoomanim", this._animateZoom, this);
        if (this._stationMoveEndHandler) {
            map.off("moveend", this._stationMoveEndHandler, this);
            this._stationMoveEndHandler = null;
        }

        if (this._canvas) L.DomUtil.remove(this._canvas);
        this._canvas = null;
        this._context = null;
        this._bounds = null;
        this._topLeft = null;
        this._zoom = null;
        this._map = null;
    },

    setDisplay(year, operators, enabled) {
        this._year = Number(year);
        this._operatorFilter = new Set(operators || []);
        this._enabled = Boolean(enabled);
    
        if (this._canvas) {
            this._canvas.style.display = this._enabled ? "block" : "none";
    
            if (!this._stationMoveEndHandler) {
                this._canvas.style.visibility = this._enabled ? "visible" : "hidden";
            }
        }
        this._reset();
    },

    _reset() {
        if (!this._map || !this._canvas || !this._context) return;

        const map = this._map;
        const mapSize = map.getSize();
        if (mapSize.x <= 0 || mapSize.y <= 0) return;

        const min = map.containerPointToLayerPoint(
            mapSize.multiplyBy(-this._padding)
        ).round();
        const max = min.add(
            mapSize.multiplyBy(1 + this._padding * 2)
        ).round();

        this._bounds = L.bounds(min, max);
        this._topLeft = map.layerPointToLatLng(this._bounds.min);
        this._zoom = map.getZoom();
        L.DomUtil.setPosition(this._canvas, this._bounds.min);

        const canvasSize = this._bounds.getSize();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelWidth = Math.max(1, Math.round(canvasSize.x * dpr));
        const pixelHeight = Math.max(1, Math.round(canvasSize.y * dpr));

        if (this._canvas.width !== pixelWidth) this._canvas.width = pixelWidth;
        if (this._canvas.height !== pixelHeight) this._canvas.height = pixelHeight;

        this._canvas.style.width = `${canvasSize.x}px`;
        this._canvas.style.height = `${canvasSize.y}px`;

        const context = this._context;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.clearRect(0, 0, canvasSize.x, canvasSize.y);

        if (!this._enabled || this._operatorFilter.size === 0) return;
        this._draw(context, canvasSize);
    },

    _animateZoom(event) {
        if (!this._map || !this._canvas || !this._topLeft || !this._bounds) return;

        const map = this._map;
        const scale = map.getZoomScale(event.zoom, this._zoom);
        const offset = map._latLngToNewLayerPoint(
            this._topLeft,
            event.zoom,
            event.center
        );

        L.DomUtil.setTransform(this._canvas, offset, scale);
    },

    _draw(context, canvasSize) {
        const map = this._map;
        const zoom = map.getZoom();
        const viewBounds = map.getBounds().pad(this._padding + 0.03);
        const year = this._year;
        const operators = this._data.operators;
        const operatorTypes = operators.map(operator =>
            getStationOperatorType(operator, year)
        );
        const stations = this._data.stations;
        const clustered = zoom <= 7;
        const cellSize = zoom <= 5 ? 8 : zoom === 6 ? 5 : 3;
        const buckets = clustered ? new Map() : null;
        const drawnPoints = clustered ? null : new Set();
        const labelCells = zoom >= 12 ? new Set() : null;
        const radius = zoom >= 11 ? 2.35 : 1.65;
        const origin = this._bounds.min;

        for (const station of stations) {
            const [lng, lat, startYear, endYear, name, operatorIndex] = station;
            if (year < startYear || (endYear !== null && year > endYear)) continue;

            const operatorType = operatorTypes[operatorIndex] || "other";
            if (!this._operatorFilter.has(operatorType)) continue;
            if (!viewBounds.contains([lat, lng])) continue;

            const point = map.latLngToLayerPoint([lat, lng]).subtract(origin);
            const x = point.x;
            const y = point.y;
            if (x < -8 || y < -8 || x > canvasSize.x + 8 || y > canvasSize.y + 8) continue;

            const color = APP_CONFIG.colors[operatorType] || APP_CONFIG.colors.other;

            if (clustered) {
                const cellX = Math.floor(x / cellSize);
                const cellY = Math.floor(y / cellSize);
                const key = `${cellX}:${cellY}:${operatorType}`;
                let bucket = buckets.get(key);
                if (!bucket) {
                    bucket = { x: 0, y: 0, count: 0, color };
                    buckets.set(key, bucket);
                }
                bucket.x += x;
                bucket.y += y;
                bucket.count += 1;
                continue;
            }

            const pointKey = `${Math.round(x)}:${Math.round(y)}`;
            if (drawnPoints.has(pointKey)) continue;
            drawnPoints.add(pointKey);

            context.beginPath();
            context.arc(x, y, radius, 0, Math.PI * 2);
            context.fillStyle = color;
            context.fill();
            context.lineWidth = 1;
            context.strokeStyle = "rgba(255,255,255,0.95)";
            context.stroke();

            if (labelCells && name) {
                const cellX = Math.floor(x / 66);
                const cellY = Math.floor(y / 19);
                const labelKey = `${cellX}:${cellY}`;
                if (!labelCells.has(labelKey)) {
                    labelCells.add(labelKey);
                    context.font = "11px 'Yu Gothic', 'Meiryo', sans-serif";
                    context.textAlign = "left";
                    context.textBaseline = "middle";
                    context.lineWidth = 3;
                    context.strokeStyle = "rgba(255,255,255,0.94)";
                    context.strokeText(name, x + 5, y - 5);
                    context.fillStyle = "#30383d";
                    context.fillText(name, x + 5, y - 5);
                }
            }
        }

        if (clustered) {
            for (const bucket of buckets.values()) {
                const x = bucket.x / bucket.count;
                const y = bucket.y / bucket.count;
                const clusterRadius = Math.min(3.2, 1.15 + Math.log2(bucket.count) * 0.35);

                context.beginPath();
                context.arc(x, y, clusterRadius, 0, Math.PI * 2);
                context.fillStyle = bucket.color;
                context.globalAlpha = 0.82;
                context.fill();
                context.globalAlpha = 1;
                context.lineWidth = 0.8;
                context.strokeStyle = "rgba(255,255,255,0.9)";
                context.stroke();
            }
        }

        // 駅一覧から選択された駅だけを、既存Canvas上に重ねて強調する。
        const selected = this._selectedStation;
        if (selected && Number.isFinite(Number(selected.lat)) && Number.isFinite(Number(selected.lng))) {
            const point = map.latLngToLayerPoint([Number(selected.lat), Number(selected.lng)]).subtract(origin);
            if (point.x >= -14 && point.y >= -14 && point.x <= canvasSize.x + 14 && point.y <= canvasSize.y + 14) {
                context.beginPath();
                context.arc(point.x, point.y, 8, 0, Math.PI * 2);
                context.lineWidth = 2.5;
                context.strokeStyle = "#f04f45";
                context.stroke();

                context.beginPath();
                context.arc(point.x, point.y, 3.2, 0, Math.PI * 2);
                context.fillStyle = "#f04f45";
                context.fill();
            }
        }
    }
});

export function createStationLayer(map, stationData) {
    if (!stationData || stationData.type !== "N05StationCollection" ||
        !Array.isArray(stationData.operators) || !Array.isArray(stationData.stations)) {
        throw new Error("N05-25の駅データ形式が正しくありません。");
    }

    const layer = new StationCanvasLayer(stationData);
    layer.addTo(map);

    return {
        setDisplay(year, operators, enabled = true) {
            layer.setDisplay(year, operators, enabled);
        },
        focusStation(station) {
            if (!station || !Number.isFinite(Number(station.lat)) || !Number.isFinite(Number(station.lng))) return;

            const map = layer._map;
            if (!map) return;

            // 連続して別の駅を選んだ場合、前の移動完了処理を解除してから移動を切り替える。
            if (layer._stationMoveEndHandler) {
                map.off("moveend", layer._stationMoveEndHandler, layer);
                layer._stationMoveEndHandler = null;
            }
            map.stop();

            layer._selectedStation = {
                name: station.name,
                lat: Number(station.lat),
                lng: Number(station.lng)
            };

            const target = L.latLng(layer._selectedStation.lat, layer._selectedStation.lng);
            const targetZoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom(), 15));
            const alreadyAtTarget = map.getZoom() === targetZoom &&
                map.getCenter().distanceTo(target) < 0.5;

            // 同じ駅・同じ縮尺なら移動せず、選択リングだけ更新する。
            if (alreadyAtTarget) {
                if (layer._canvas) {
                    layer._canvas.style.visibility = layer._enabled ? "visible" : "hidden";
                }
                layer._reset();
                return;
            }

            // 駅選択で地図を移動している間だけ、ずれて見える駅描画を一時的に隠す。
            // 通常のホイールズーム・ドラッグでは駅表示を隠さない。
            if (layer._canvas) layer._canvas.style.visibility = "hidden";

            const finishStationMove = () => {
                if (layer._stationMoveEndHandler !== finishStationMove) return;
                layer._stationMoveEndHandler = null;
                if (layer._canvas) {
                    layer._canvas.style.visibility = layer._enabled ? "visible" : "hidden";
                }
                layer._reset();
            };

            layer._stationMoveEndHandler = finishStationMove;
            map.once("moveend", finishStationMove, layer);
            map.flyTo(
                target,
                targetZoom,
                { animate: true, duration: 0.8, easeLinearity: 0.25 }
            );
        },
        clearFocusedStation() {
            const map = layer._map;
            if (map && layer._stationMoveEndHandler) {
                map.off("moveend", layer._stationMoveEndHandler, layer);
                layer._stationMoveEndHandler = null;
                map.stop();
            }
            layer._selectedStation = null;
            if (layer._canvas) {
                layer._canvas.style.visibility = layer._enabled ? "visible" : "hidden";
            }
            layer._reset();
        }
    };
}
