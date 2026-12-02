import { getRailwayDisplayName } from "./history.js";

function getGroupKey(railway) {
    return railway.routeGroupKey || [
        railway.source,
        railway.name,
        railway.operator
    ].join("|");
}

export function searchRailways(railways, query, limit = 30, year = 2025) {
    const keyword = query.trim().toLocaleLowerCase("ja");
    if (!keyword) return [];

    const matching = railways.filter(railway => {
        const targets = [
            railway.name,
            railway.operator,
            getRailwayDisplayName(railway, year),
            ...(railway.aliases || [])
        ];
        return targets.some(value =>
            String(value || "").toLocaleLowerCase("ja").includes(keyword)
        );
    });

    const groups = new Map();

    for (const railway of matching) {
        const key = getGroupKey(railway);
        let group = groups.get(key);

        if (!group) {
            group = {
                ...railway,
                sectionCount: 0,
                _operators: new Set(),
                _operatorTypes: new Set()
            };
            groups.set(key, group);
        }

        group.sectionCount += 1;
        if (railway.operator) group._operators.add(railway.operator);
        if (railway.operatorType) group._operatorTypes.add(railway.operatorType);
    }

    return Array.from(groups.values()).map(group => {
        const operators = Array.from(group._operators);
        const operatorTypes = Array.from(group._operatorTypes);
        const { _operators, _operatorTypes, ...result } = group;

        return {
            ...result,
            operator: operators.length > 1 ? operators.join("・") : (operators[0] || result.operator),
            operatorType: operatorTypes.length === 1 ? operatorTypes[0] : "other"
        };
    }).slice(0, limit);
}
