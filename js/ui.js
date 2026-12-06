import {
    getOperatorDisplayNameAtYear,
    getRailwayDisplayName,
    formatOperatorDisplayName
} from "./history.js";

function formatN05RoutePeriods(railway) {
    const history = railway.routeHistory;

    if (
        !history ||
        !Array.isArray(history.periods) ||
        history.periods.length === 0
    ) {
        return "不明";
    }

    return history.periods.map(period => {
        const startLabel = Number.isInteger(period.start)
            ? `${period.start}年`
            : "開始年不明";

        const endLabel = period.end === Infinity
            ? "現在"
            : period.end === null
                ? "終了年不明"
                : `${period.end}年`;

        const operatorLabel = period.operatorName
            ? `（${escapeHtml(formatOperatorDisplayName(period.operatorName))}）`
            : "";

        return `${startLabel}〜${endLabel}${operatorLabel}`;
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

    element.textContent =
        `表示中：${count.toLocaleString("ja-JP")} / 全 ${total.toLocaleString("ja-JP")} 区間`;
}

export function updateDataStatus(message) {
    document.querySelector("#dataStatus").textContent = message;
}

export function updateTimelineStatus(
    hasHistory,
    hasPre1950Data = false
) {
    const element = document.querySelector("#timelineStatus");

    if (hasPre1950Data) {
        element.textContent =
            "戦前路線データ（1872〜1949年）＋N05-25（1950〜2025年）";
        return;
    }

    if (hasHistory) {
        element.textContent =
            "N05-25鉄道時系列データを使用（1950〜2025年） / 戦前データ未登録";
        return;
    }

    element.textContent = "歴史データ未登録";
}

export function showRouteDetail(
    railway,
    year,
    stations = [],
    onStationSelect = null
) {
    const info = document.querySelector("#routeInfo");
    const container = info || document.querySelector("#routeDetail");

    const operatorName = getOperatorDisplayNameAtYear(
        railway,
        year
    );

    const routeDisplayName = getRailwayDisplayName(
        railway,
        year
    );

    const n05Period = railway.source === "n05"
        ? `
            <p>
                <span class="detail-label">営業期間：</span>
                ${escapeHtml(formatN05RoutePeriods(railway))}
            </p>
        `
        : "";

    const pre1950Period = railway.source === "pre1950"
        ? `
            <p>
                <span class="detail-label">この線路位置の有効期間：</span>
                ${escapeHtml(railway.validFrom)}年〜${escapeHtml(railway.validTo)}年
            </p>
        `
        : "";

    const opened =
        railway.source !== "n05" && railway.opened
            ? `
                <p>
                    <span class="detail-label">開業：</span>
                    ${escapeHtml(railway.opened)}年
                </p>
            `
            : "";

    const closed =
        railway.source !== "n05" && railway.closed
            ? `
                <p>
                    <span class="detail-label">廃止：</span>
                    ${escapeHtml(railway.closed)}年
                </p>
            `
            : "";

    const sectionCount = railway.sectionCount > 1
        ? `
            <p>
                <span class="detail-label">該当区間：</span>
                ${railway.sectionCount.toLocaleString("ja-JP")}区間
            </p>
        `
        : "";

    const geometryNote = railway.geometryNote
        ? `
            <p>
                <span class="detail-label">位置情報の注記：</span>
                ${escapeHtml(railway.geometryNote)}
            </p>
        `
        : "";

    const transitionNote = railway.transitionNote
        ? `
            <p>
                <span class="detail-label">変遷備考：</span>
                ${escapeHtml(railway.transitionNote)}
            </p>
        `
        : "";

    const historyNote = railway.historyNote
        ? `
            <p>
                <span class="detail-label">変遷備考：</span>
                ${escapeHtml(railway.historyNote)}
            </p>
        `
        : "";

    const sourceInfo = railway.sourceInfo
        ? `
            <p>
                <span class="detail-label">出典：</span>
                ${escapeHtml(railway.sourceInfo)}
            </p>
        `
        : "";

    const snapshotNote = railway.source === "n02Fallback"
        ? `<p class="detail-label">※ N02-21の2021年時点の補完データです。</p>`
        : "";

    container.innerHTML = `
        <h3>${escapeHtml(routeDisplayName)}</h3>

        <button type="button" id="clearRouteSelection" class="clear-route-selection">
            選択解除
        </button>

        <p>
            <span class="detail-label">事業者：</span>
            ${escapeHtml(operatorName || "未登録")}
        </p>

        <p>
            <span class="detail-label">${year}年時点の状態：</span>
            ${escapeHtml(railway.status || "未登録")}
        </p>

        ${sectionCount}
        ${opened}
        ${closed}
        ${n05Period}
        ${pre1950Period}
        ${geometryNote}
        ${transitionNote}
        ${historyNote}
        ${sourceInfo}
        ${snapshotNote}

        ${railway.description
            ? `<p>${escapeHtml(railway.description)}</p>`
            : ""}
    `;

    renderRouteStations(
        railway,
        year,
        stations,
        onStationSelect
    );
}

function renderRouteStations(
    railway,
    year,
    stations,
    onStationSelect
) {
    const section = document.querySelector("#routeStations");
    const title = document.querySelector("#routeStationTitle");
    const count = document.querySelector("#routeStationCount");
    const list = document.querySelector("#routeStationList");

    if (!section || !title || !count || !list) {
        return;
    }

    title.textContent =
        `${getRailwayDisplayName(railway, year)}（${year}年時点の駅一覧）`;

    count.textContent =
        `${stations.length.toLocaleString("ja-JP")}駅`;

    list.replaceChildren();

    if (stations.length === 0) {
        const item = document.createElement("li");

        item.className = "route-station-empty";
        item.textContent =
            "この路線・年代に該当する駅データはありません。";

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

            button.disabled =
                !Number.isFinite(Number(station.lat)) ||
                !Number.isFinite(Number(station.lng));

            button.title = `${station.name}の位置へ移動`;

            number.className = "route-station-number";
            number.textContent = String(index + 1);

            name.className = "route-station-name";
            name.textContent = station.name;

            button.append(number, name);

            if (
                !button.disabled &&
                typeof onStationSelect === "function"
            ) {
                button.addEventListener("click", () => {
                    onStationSelect(station);
                });
            }

            item.append(button);
            fragment.append(item);
        });

        list.append(fragment);
    }

    section.hidden = false;
}

export function renderSearchResults(
    results,
    onSelect,
    year = 2025
) {
    const container = document.querySelector("#searchResults");

    container.replaceChildren();

    results.forEach(railway => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "search-result";

        button.innerHTML = `
            ${escapeHtml(getRailwayDisplayName(railway, year))}
            <small>
                ${railway.sectionCount > 1
                    ? `${railway.sectionCount.toLocaleString("ja-JP")}区間`
                    : ""}
            </small>
        `;

        button.addEventListener("click", () => {
            onSelect(railway);
        });

        container.append(button);
    });
}

export function clearRouteDetail() {
    const info = document.querySelector("#routeInfo");
    const section = document.querySelector("#routeStations");
    const list = document.querySelector("#routeStationList");

    if (info) {
        info.innerHTML = `
            <p class="empty-message">
                地図上の路線を選択すると、ここに情報が表示されます。
            </p>
        `;
    }

    if (section) {
        section.hidden = true;
    }

    if (list) {
        list.replaceChildren();
    }
}