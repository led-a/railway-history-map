import { getOperatorDisplayNameAtYear, getRailwayDisplayName } from "./history.js";

function formatN05RoutePeriods(railway) {
    const history = railway.routeHistory;

    if (!history || !Array.isArray(history.periods) || history.periods.length === 0) {
        return "不明";
    }

    return history.periods.map((period, index) => {
        let startLabel;

        if (index === 0) {
            if (Number.isInteger(history.openingYear)) {
                startLabel = `${history.openingYear}年`;
            } else if (period.start === 1950) {
                startLabel = "1950年以前（正確な年不明）";
            } else {
                startLabel = "開始年不明";
            }
        } else {
            startLabel = `${period.start}年`;
        }

        const endLabel = period.end === Infinity
            ? "現在"
            : period.end === null
                ? "終了年不明"
                : `${period.end}年`;

        return `${startLabel}〜${endLabel}`;
    }).join("、");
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

export function updateRouteCount(count, total) {
    const element = document.querySelector("#routeCount");
    element.textContent = `表示中：${count.toLocaleString("ja-JP")} / 全 ${total.toLocaleString("ja-JP")} 区間`;
}

export function updateDataStatus(message) {
    document.querySelector("#dataStatus").textContent = message;
}

export function updateTimelineStatus(hasHistory) {
    document.querySelector("#timelineStatus").textContent = hasHistory
        ? "N05-25鉄道時系列データを使用（1950年以降・最新属性2025年）"
        : "歴史データ未登録";
}

export function showRouteDetail(railway, year, stations = [], onStationSelect = null) {
    const info = document.querySelector("#routeInfo");
    const container = info || document.querySelector("#routeDetail");
    const operatorLabels = {
        jr: "JR",
        jnr: "日本国有鉄道",
        ministry: "鉄道省",
        other: "その他"
    };
    const operatorName = getOperatorDisplayNameAtYear(railway, year);
    const routeDisplayName = getRailwayDisplayName(railway, year);
    const n05Period = railway.source === "n05"
        ? `<p><span class="detail-label">営業期間：</span>${railway.periodStart == null ? "不明" : `${railway.periodStart}年`}～${railway.periodEnd == null ? "現在" : `${railway.periodEnd}年`}</p>`
        : "";
    const opened = railway.opened
        ? `<p><span class="detail-label">開業：</span>${escapeHtml(railway.opened)}年</p>`
        : "";
    const closed = railway.closed
        ? `<p><span class="detail-label">廃止：</span>${escapeHtml(railway.closed)}</p>`
        : "";
    const sectionCount = railway.sectionCount > 1
        ? `<p><span class="detail-label">該当区間：</span>${railway.sectionCount.toLocaleString("ja-JP")}区間</p>`
        : "";
    const geometryNote = railway.geometryNote
        ? `<p><span class="detail-label">位置情報の注記：</span>${escapeHtml(railway.geometryNote)}</p>`
        : "";
    const transitionNote = railway.transitionNote
        ? `<p><span class="detail-label">変遷備考：</span>${escapeHtml(railway.transitionNote)}</p>`
        : "";
    const snapshotNote = railway.source === "n02Fallback"
        ? `<p class="detail-label">※ N02-21の2021年時点の補完データです。</p>`
        : "";

    container.innerHTML = `
        <h3>${escapeHtml(routeDisplayName)}</h3>
        <button type="button" id="clearRouteSelection" class="clear-route-selection">選択解除</button>
        <p><span class="detail-label">事業者：</span>${escapeHtml(operatorName || "未登録")}</p>
        <p><span class="detail-label">${year}年時点の状態：</span>${escapeHtml(railway.status || "未登録")}</p>
        ${sectionCount}
        ${opened}
        ${n05Period}
        ${closed}
        ${geometryNote}
        ${transitionNote}
        ${snapshotNote}
        ${railway.description ? `<p>${escapeHtml(railway.description)}</p>` : ""}
    `;

    renderRouteStations(railway, year, stations, onStationSelect);
}

function renderRouteStations(railway, year, stations, onStationSelect) {
    const section = document.querySelector("#routeStations");
    const title = document.querySelector("#routeStationTitle");
    const count = document.querySelector("#routeStationCount");
    const list = document.querySelector("#routeStationList");
    if (!section || !title || !count || !list) return;

    title.textContent = `${getRailwayDisplayName(railway, year)}（${year}年時点の駅一覧）`;
    count.textContent = `${stations.length.toLocaleString("ja-JP")}駅`;
    list.replaceChildren();

    if (stations.length === 0) {
        const item = document.createElement("li");
        item.className = "route-station-empty";
        item.textContent = "この路線・年代に該当する駅データはありません。";
        list.append(item);
    } else {
        const fragment = document.createDocumentFragment();
        stations.forEach((station, index) => {
            const item = document.createElement("li");
            const button = document.createElement("button");
            const number = document.createElement("span");
            const name = document.createElement("span");

            button.type = "button";
            button.className = "route-station-button";
            button.disabled = !Number.isFinite(Number(station.lat)) || !Number.isFinite(Number(station.lng));
            button.title = `${station.name}の位置へ移動`;

            number.className = "route-station-number";
            number.textContent = String(index + 1);
            name.className = "route-station-name";
            name.textContent = station.name;

            button.append(number, name);
            if (!button.disabled && typeof onStationSelect === "function") {
                button.addEventListener("click", () => onStationSelect(station));
            }

            item.append(button);
            fragment.append(item);
        });
        list.append(fragment);
    }

    section.hidden = false;
}

export function renderSearchResults(results, onSelect, year = 2025) {
    const container = document.querySelector("#searchResults");
    container.replaceChildren();

    results.forEach(railway => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-result";
        button.innerHTML = `
            ${escapeHtml(getRailwayDisplayName(railway, year))}
            <small>${railway.sectionCount > 1 ? `${railway.sectionCount.toLocaleString("ja-JP")}区間` : ""}</small>
        `;
        button.addEventListener("click", () => onSelect(railway));
        container.append(button);
    });
}

export function clearRouteDetail() {
    const info = document.querySelector("#routeInfo");
    const section = document.querySelector("#routeStations");
    const list = document.querySelector("#routeStationList");

    if (info) {
        info.innerHTML = `
            <p class="empty-message">地図上の路線を選択すると、ここに情報が表示されます。</p>
        `;
    }
    if (section) section.hidden = true;
    if (list) list.replaceChildren();
}
