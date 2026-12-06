import {
    existsAtYear,
    getOperatorAtYear,
    getOperatorNameAtYear,
    getOperatorFilterKey
} from "./history.js";

export function getFilterSettings() {
    const operators = Array.from(
        document.querySelectorAll("[data-operator]:checked")
    ).map(input => input.dataset.operator);

    return {
        operators,

        showHistorical:
            document.querySelector("#showHistorical")?.checked ?? true,

        showUnfinished:
            document.querySelector("#showUnfinished")?.checked ?? true,

        showStations:
            document.querySelector("#showStations")?.checked ?? true
    };
}

export function filterRailways(railways, settings, year) {
    return railways
        .filter(railway => {
            if (
                (
                    railway.source === "historical" ||
                    railway.source === "pre1950"
                ) &&
                !settings.showHistorical
            ) {
                return false;
            }

            if (
                railway.source === "unfinished" &&
                !settings.showUnfinished
            ) {
                return false;
            }

            if (
                railway.source === "n05" &&
                railway.isHistoricalVersion &&
                !settings.showHistorical
            ) {
                return false;
            }

            if (!existsAtYear(railway, year)) {
                return false;
            }

            const operatorType = getOperatorAtYear(
                railway,
                year
            );

            return settings.operators.includes(
                getOperatorFilterKey(operatorType)
            );
        })
        .map(railway => ({
            ...railway,

            operator: getOperatorNameAtYear(
                railway,
                year
            ),

            operatorType: getOperatorAtYear(
                railway,
                year
            ),

            status:
                railway.source === "n05" ||
                railway.source === "n02Fallback"
                    ? "営業"
                    : railway.status
        }));
}