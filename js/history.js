function toYear(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return null;
    }

    if (typeof value === "number") {
        return value;
    }

    const match = String(value).match(/\d{4}/);

    return match ? Number(match[0]) : null;
}

export function getOperatorFilterKey(operatorType) {
    return operatorType === "jr" || operatorType === "jnr"
        ? "jr-family"
        : operatorType;
}

function getN05OperatorPeriod(railway, year) {
    if (!Array.isArray(railway.operatorPeriods)) {
        return null;
    }

    return railway.operatorPeriods.find(period =>
        year >= period.start &&
        (
            period.end === null ||
            period.end === Infinity ||
            year <= period.end
        )
    ) || null;
}

export function getOperatorAtYear(railway, year) {
    if (railway.source === "n05") {
        const period = getN05OperatorPeriod(
            railway,
            year
        );

        if (period) return period.operatorType;

        if (Array.isArray(railway.operatorPeriods)) {
            return null;
        }

        if (railway.formerJnr) {
            return year < 1987 ? "jnr" : "jr";
        }
    }

    if (!railway.history || railway.history.length === 0) {
        return railway.operatorType || "other";
    }

    const period = railway.history.find(item => {
        const start = toYear(item.start);
        const end = toYear(item.end);

        return (
            (start === null || year >= start) &&
            (end === null || year <= end)
        );
    });

    return period
        ? (period.operatorType || "other")
        : null;
}

export function getOperatorNameAtYear(railway, year) {
    if (railway.source === "n05") {
        const period = getN05OperatorPeriod(
            railway,
            year
        );

        if (period) return period.operatorName;

        if (railway.formerJnr) {
            if (year < 1987) {
                return "日本国有鉄道";
            }

            return railway.operator || "JR各社";
        }
    }

    return railway.operator || "未登録";
}

export function existsAtYear(railway, year) {
    if (railway.source === "pre1950") {
        const start = toYear(railway.validFrom);
        const end = toYear(railway.validTo);

        return (
            start !== null &&
            end !== null &&
            year >= start &&
            year <= end
        );
    }

    if (railway.source === "n05") {
        const start = toYear(railway.periodStart) ?? 1950;

        const end =
            railway.periodEndRaw === 9999 ||
            railway.periodEndRaw === "9999"
                ? null
                : toYear(
                    railway.periodEnd ??
                    railway.periodEndRaw
                );

        return (
            year >= start &&
            (end === null || year <= end)
        );
    }

    if (railway.source === "n02Fallback") {
        return (
            year >= railway.periodStart &&
            year <= railway.periodEnd
        );
    }

    const opened = toYear(railway.opened);
    const closed = toYear(railway.closed);

    if (opened !== null && year < opened) {
        return false;
    }

    if (closed !== null && year > closed) {
        return false;
    }

    if (railway.history && railway.history.length > 0) {
        return getOperatorAtYear(railway, year) !== null;
    }

    return true;
}

export function hasHistoricalData(railways) {
    return railways.some(railway =>
        railway.source === "n05" ||
        railway.source === "historical" ||
        railway.source === "pre1950" ||
        (
            railway.history &&
            railway.history.length > 0
        )
    );
}

const DISPLAY_OPERATOR_NAMES = {
    "北海道旅客鉄道": "JR北海道",
    "東日本旅客鉄道": "JR東日本",
    "東海旅客鉄道": "JR東海",
    "西日本旅客鉄道": "JR西日本",
    "四国旅客鉄道": "JR四国",
    "九州旅客鉄道": "JR九州",
    "日本貨物鉄道": "JR貨物",
    "東京地下鉄": "東京メトロ"
};

export function formatOperatorDisplayName(value) {
    return String(value ?? "")
        .split("・")
        .map(part =>
            part
                .normalize("NFKC")
                .replace(/[（(]旧国鉄[）)]/g, "")
                .replace(/株式会社|有限会社/g, "")
                .trim()
        )
        .filter(Boolean)
        .map(name =>
            DISPLAY_OPERATOR_NAMES[name] || name
        )
        .join("・");
}

export function getOperatorDisplayNameAtYear(railway, year) {
    if (!railway) return "未登録";

    return formatOperatorDisplayName(
        getOperatorNameAtYear(railway, year) ||
        railway.originalOperator ||
        railway.operator
    ) || "未登録";
}

export function getRailwayDisplayName(railway, year) {
    if (!railway) return "名称未登録";

    const routeName = String(
        railway.name ?? ""
    ).trim();

    const operatorName = getOperatorDisplayNameAtYear(
        railway,
        year
    );

    if (!operatorName || operatorName === "未登録") {
        return routeName || "名称未登録";
    }

    if (!routeName) {
        return operatorName;
    }

    return `${operatorName} ${routeName}`;
}