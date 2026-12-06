import { APP_CONFIG } from "./config.js";

import { loadRailwayData } from "./railwayData.js";

import {
    initMap,
    renderRailways,
    fitMapToRailways,
    focusRailway,
    clearRailwayFocus
} from "./map.js";

import {
    getFilterSettings,
    filterRailways
} from "./filter.js";

import { searchRailways } from "./search.js";
import { initTimeline } from "./timeline.js";
import { hasHistoricalData } from "./history.js";

import { createStationLayer } from "./stationLayer.js";

import {
    createStationIndex,
    getStationsForRailway
} from "./stationData.js";

import {
    updateRouteCount,
    updateDataStatus,
    updateTimelineStatus,
    showRouteDetail,
    renderSearchResults,
    clearRouteDetail
} from "./ui.js";

import { closeSettingsPanel } from "./mobileSettings.js";

let allRailways = [];
let visibleRailways = [];

let currentYear = APP_CONFIG.timeline.initialYear;

let selectedRailwayKey = null;

let stationLayer = null;
let stationIndex = null;

function focusStationAndCloseSettings(station) {
    stationLayer?.focusStation(station);
    closeSettingsPanel();
}

function getRailwayKey(railway) {
    return railway.routeGroupKey || JSON.stringify([
        railway.source,
        railway.name,
        railway.operator
    ]);
}

function refreshMap() {
    const settings = getFilterSettings();

    visibleRailways = filterRailways(
        allRailways,
        settings,
        currentYear
    );

    if (stationLayer) {
        stationLayer.setDisplay(
            currentYear,
            settings.operators,
            settings.showStations
        );
    }

    renderRailways(
        visibleRailways,
        currentYear
    );

    updateRouteCount(
        visibleRailways.length,
        allRailways.length
    );

    if (selectedRailwayKey) {
        const selectedRailway = visibleRailways.find(
            railway =>
                getRailwayKey(railway) === selectedRailwayKey
        );

        if (selectedRailway) {
            showRouteDetail(
                selectedRailway,
                currentYear,
                getStationsForRailway(
                    stationIndex,
                    selectedRailway,
                    currentYear,
                    visibleRailways
                ),
                station => focusStationAndCloseSettings(station)
            );

            // 年代を変更しても、同じ路線系統の選択状態を維持する。
            focusRailway(
                selectedRailway,
                visibleRailways,
                currentYear
            );
        } else {
            clearRailwaySelection();
        }
    }

    handleSearch();
}

function handleSearch() {
    const input = document.querySelector("#searchInput");

    if (!input) return;

    const results = searchRailways(
        visibleRailways,
        input.value,
        30,
        currentYear
    );

    renderSearchResults(
        results,
        railway => {
            toggleRailwaySelection(railway);
        },
        currentYear
    );
}

function selectRailway(railway) {
    selectedRailwayKey = getRailwayKey(railway);

    updateSettingsTabLabels();

    showRouteDetail(
        railway,
        currentYear,
        getStationsForRailway(
            stationIndex,
            railway,
            currentYear,
            visibleRailways
        ),
        station => focusStationAndCloseSettings(station)
    );

    focusRailway(
        railway,
        visibleRailways,
        currentYear
    );
}

function clearRailwaySelection() {
    clearRailwayFocus();

    stationLayer?.clearFocusedStation();

    clearRouteDetail();

    selectedRailwayKey = null;

    updateSettingsTabLabels();
}

function toggleRailwaySelection(railway) {
    if (
        selectedRailwayKey === getRailwayKey(railway)
    ) {
        clearRailwaySelection();
        return;
    }

    selectRailway(railway);
}

function setupFilters() {
    document.querySelectorAll("[data-operator]")
        .forEach(input => {
            input.addEventListener("change", refreshMap);
        });

    document.querySelector("#showHistorical")
        .addEventListener("change", refreshMap);

    document.querySelector("#showUnfinished")
        .addEventListener("change", refreshMap);

    document.querySelector("#showStations")
        .addEventListener("change", refreshMap);
}

function setupSearch() {
    document.querySelector("#searchInput")
        .addEventListener("input", handleSearch);
}

function setupMapControls() {
    document.querySelector("#fitMapButton")
        .addEventListener("click", () => {
            fitMapToRailways(visibleRailways);
        });

    window.addEventListener(
        "railway-selected",
        event => {
            toggleRailwaySelection(event.detail);
        }
    );

    document.querySelector("#routeDetail")
        .addEventListener("click", event => {
            if (
                event.target.closest("#clearRouteSelection")
            ) {
                clearRailwaySelection();
            }
        });
}

function updateOperatorFilterLabel(year) {
    const label = document.querySelector("#operatorFamilyLabel");
    const color = document.querySelector("#operatorFamilyColor");

    const numericYear = Number(year);

    const isBeforeJnr = numericYear < 1949;
    const isJnrEra =
        numericYear >= 1949 &&
        numericYear < 1987;

    if (label) {
        if (isBeforeJnr) {
            label.textContent = "国鉄成立前";
        } else if (isJnrEra) {
            label.textContent = "日本国有鉄道";
        } else {
            label.textContent = "JR";
        }
    }

    if (color) {
        color.classList.toggle(
            "color-jnr",
            isBeforeJnr || isJnrEra
        );

        color.classList.toggle(
            "color-jr",
            !isBeforeJnr && !isJnrEra
        );
    }
}

function updateSettingsTabLabels() {
    const hasSelection = selectedRailwayKey !== null;

    const openButton = document.querySelector(
        "#openSettingsButton"
    );

    const closeButton = document.querySelector(
        "#closeSettingsButton"
    );

    openButton.lastChild.textContent = hasSelection
        ? "設定/路線情報"
        : "設定";

    closeButton.lastChild.textContent = hasSelection
        ? "設定/路線情報を閉じる"
        : "設定を閉じる";

    openButton.setAttribute(
        "aria-label",
        hasSelection
            ? "設定・路線情報を開く"
            : "設定を開く"
    );

    closeButton.setAttribute(
        "aria-label",
        hasSelection
            ? "設定・路線情報を閉じる"
            : "設定を閉じる"
    );
}

async function startApp() {
    const map = initMap();

    setupFilters();
    setupSearch();
    setupMapControls();

    initTimeline(year => {
        currentYear = year;

        updateOperatorFilterLabel(year);

        refreshMap();
    });

    try {
        const result = await loadRailwayData();

        allRailways = result.routes;

        stationLayer = createStationLayer(
            map,
            result.stationData
        );

        stationIndex = createStationIndex(
            result.stationData
        );

        updateTimelineStatus(
            hasHistoricalData(allRailways),
            result.pre1950Count > 0
        );

        updateDataStatus(
            `N05-25：${result.n05Count.toLocaleString("ja-JP")}区間 / ` +
            `N02補完：${result.n02FallbackCount.toLocaleString("ja-JP")}区間 / ` +
            `駅：${result.stationData.stations.length.toLocaleString("ja-JP")}件 / ` +
            `戦前路線：${result.pre1950Count.toLocaleString("ja-JP")}区間 / ` +
            `歴史路線：${result.historicalCount.toLocaleString("ja-JP")}区間 / ` +
            `工事線：${result.unfinishedCount.toLocaleString("ja-JP")}区間`
        );

        refreshMap();

        fitMapToRailways(
            visibleRailways.filter(
                route => route.operatorType === "jr"
            )
        );
    } catch (error) {
        console.error(error);

        updateDataStatus(error.message);

        document.querySelector("#routeCount").textContent =
            "路線データを読み込めませんでした。";
    }
}

startApp();