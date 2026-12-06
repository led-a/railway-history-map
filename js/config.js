export const APP_CONFIG = {
    title: "日本鉄道路線変遷マップ",

    map: {
        center: [36.2048, 138.2529],
        zoom: 5,
        minZoom: 4,
        maxZoom: 18
    },

    timeline: {
        minYear: 1872,
        maxYear: 2025,
        initialYear: 2025,
        playbackInterval: 1000
    },

    data: {
        n02: "./data/source/n02-21/N02-21_RailroadSection.geojson",
        n05: "./data/source/n05-25/N05-25_RailroadSection2.geojson",
        stations: "./data/source/n05-25/N05-25_Stations_compact.json",

        routes: "./data/custom/routes.json",
        history: "./data/custom/railway_history.json",
        historical: "./data/custom/historical_routes.geojson",
        unfinished: "./data/custom/unfinished_routes.geojson",
        operators: "./data/custom/operators.json",

        pre1950: "./data/custom/pre1950_routes.geojson"
    },

    colors: {
        jr: "#2E9D70",
        jnr: "#39758c",
        ministry: "#e59a37",
        other: "#929ba6",
        unfinished: "#e74c3c"
    }
};